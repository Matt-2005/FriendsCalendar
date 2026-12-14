import "server-only";
import { randomInt } from "crypto";
import { prisma } from "./prisma";
import { dayKey } from "./dates";
import { sendPush } from "./push";
import type { UserVM } from "./queries";

/**
 * Jeu de Noël (provisoire) : chacun propose N défis, puis tirage au sort.
 * Chacun reçoit N défis proposés par d'autres, à réaliser en douce pendant le repas.
 * N est choisi par les admins du groupe (3 par défaut).
 */
export const NOEL_PER_PERSON_DEFAULT = 3;
export const NOEL_PER_PERSON_MIN = 1;
export const NOEL_PER_PERSON_MAX = 5;
export const NOEL_TEXT_MIN = 4;
export const NOEL_TEXT_MAX = 1000;

/**
 * L'onglet n'existe qu'en décembre (heure de Paris). NOEL_GAME=on|off force l'affichage.
 * L'année sert à ranger les défis : le jeu repart de zéro chaque Noël.
 */
export function noelYear(date = new Date()) {
  return Number(dayKey(date).slice(0, 4));
}

export function noelOpen(date = new Date()) {
  const flag = process.env.NOEL_GAME;
  if (flag === "on") return true;
  if (flag === "off") return false;
  return dayKey(date).slice(5, 7) === "12";
}

const userSelect = { id: true, pseudo: true, avatarUrl: true } as const;

/** Idées de l'année proposées par les membres actuels du groupe (celles des anciens membres sont ignorées) */
function ideasWhere(groupId: number, year: number) {
  return { groupId, year, author: { memberships: { some: { groupId, status: "ACTIVE" as const } } } };
}

export function groupIdeas(groupId: number, year: number) {
  return prisma.noelChallenge.findMany({
    where: ideasWhere(groupId, year),
    select: { id: true, text: true, authorId: true },
    orderBy: { id: "asc" },
  });
}

export function getDraw(groupId: number, year: number) {
  return prisma.noelDraw.findUnique({ where: { groupId_year: { groupId, year } } });
}

/** Nombre de défis par personne pour ce groupe cette année */
export async function getPerPerson(groupId: number, year: number) {
  const setting = await prisma.noelSetting.findUnique({ where: { groupId_year: { groupId, year } } });
  return setting?.perPerson ?? NOEL_PER_PERSON_DEFAULT;
}

export type NoelState = {
  year: number;
  perPerson: number;
  drawnAt: string | null;
  revealedAt: string | null;
  myIdeas: { id: number; text: string }[];
  /** Avancement de chaque membre (nombre d'idées seulement : les idées restent secrètes) */
  progress: { user: UserVM; count: number }[];
  /** Après le tirage : mes défis à réaliser */
  myChallenges: { id: number; text: string; done: boolean }[];
  /** Après la révélation : qui avait quoi */
  reveal: { user: UserVM; done: number; challenges: { text: string; author: string; done: boolean }[] }[];
};

export async function getNoelState(groupId: number, meId: number, year = noelYear()): Promise<NoelState> {
  const [draw, perPerson, members, ideas] = await Promise.all([
    getDraw(groupId, year),
    getPerPerson(groupId, year),
    prisma.user.findMany({
      where: { memberships: { some: { groupId, status: "ACTIVE" } } },
      select: userSelect,
      orderBy: { pseudo: "asc" },
    }),
    prisma.noelChallenge.findMany({
      where: ideasWhere(groupId, year),
      select: { id: true, text: true, authorId: true, assigneeId: true, doneAt: true, author: { select: { pseudo: true } } },
      orderBy: { id: "asc" },
    }),
  ]);

  const count = new Map<number, number>();
  for (const i of ideas) count.set(i.authorId, (count.get(i.authorId) ?? 0) + 1);

  const reveal =
    draw?.revealedAt
      ? members
          .map((u) => {
            const mine = ideas.filter((i) => i.assigneeId === u.id);
            return {
              user: u,
              done: mine.filter((i) => i.doneAt).length,
              challenges: mine.map((i) => ({ text: i.text, author: i.author.pseudo, done: i.doneAt !== null })),
            };
          })
          .filter((r) => r.challenges.length > 0)
          // Classement : le plus de défis réussis en premier
          .sort((a, b) => b.done - a.done)
      : [];

  return {
    year,
    perPerson,
    drawnAt: draw?.drawnAt.toISOString() ?? null,
    revealedAt: draw?.revealedAt?.toISOString() ?? null,
    myIdeas: ideas.filter((i) => i.authorId === meId).map(({ id, text }) => ({ id, text })),
    progress: members.map((u) => ({ user: u, count: count.get(u.id) ?? 0 })),
    myChallenges: draw
      ? ideas.filter((i) => i.assigneeId === meId).map(({ id, text, doneAt }) => ({ id, text, done: doneAt !== null }))
      : [],
    reveal,
  };
}

// ===== Tirage au sort =====

function shuffle<T>(arr: T[]) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

type Idea = { id: number; authorId: number };

/**
 * Donne perPerson idées à chaque participant :
 * - jamais une de ses propres idées (obligatoire) ;
 * - si possible, pas deux idées de la même personne (pour mélanger davantage).
 * Tirage vraiment au hasard (essais successifs), avec une solution de secours qui marche toujours.
 */
export function assignIdeas(ideas: Idea[], participants: number[], perPerson: number): Map<number, number> {
  const slots = participants.flatMap((p) => Array<number>(perPerson).fill(p));

  const valid = (order: number[], strict: boolean) => {
    const seen = new Set<string>();
    for (let i = 0; i < ideas.length; i++) {
      if (ideas[i].authorId === order[i]) return false;
      if (strict) {
        const k = `${order[i]}:${ideas[i].authorId}`;
        if (seen.has(k)) return false;
        seen.add(k);
      }
    }
    return true;
  };

  // Recevoir ses défis de personnes toutes différentes n'est possible que s'il y a assez de monde
  const strict = participants.length >= 3 && participants.length - 1 >= perPerson;
  for (let t = 0; t < 3000; t++) {
    const order = shuffle(slots);
    if (valid(order, strict)) return new Map(ideas.map((idea, i) => [idea.id, order[i]]));
  }

  // Secours (fréquent avec beaucoup de défis par personne) : on place les participants
  // en cercle, au hasard, et chacun donne ses défis aux suivants. Respecte toujours les règles.
  const ring = shuffle(participants);
  const n = ring.length;
  const result = new Map<number, number>();
  ring.forEach((p, i) => {
    shuffle(ideas.filter((idea) => idea.authorId === p)).forEach((idea, k) =>
      result.set(idea.id, ring[(i + 1 + (k % (n - 1))) % n])
    );
  });
  return result;
}

export type DrawCheck =
  | { ok: true; ideas: Idea[]; participants: number[]; absent: UserVM[]; perPerson: number }
  | { ok: false; error: string };

/** Peut-on lancer le tirage ? Participants = membres qui ont proposé au moins une idée. */
export async function checkDraw(groupId: number, year: number): Promise<DrawCheck> {
  const [members, ideas, perPerson] = await Promise.all([
    prisma.user.findMany({ where: { memberships: { some: { groupId, status: "ACTIVE" } } }, select: userSelect }),
    groupIdeas(groupId, year),
    getPerPerson(groupId, year),
  ]);
  const count = new Map<number, number>();
  for (const i of ideas) count.set(i.authorId, (count.get(i.authorId) ?? 0) + 1);

  const unfinished = members.filter((u) => {
    const c = count.get(u.id) ?? 0;
    return c > 0 && c !== perPerson;
  });
  if (unfinished.length) {
    return { ok: false, error: `En attente de ${unfinished.map((u) => u.pseudo).join(", ")} (idées pas toutes proposées)` };
  }
  const participants = members.filter((u) => (count.get(u.id) ?? 0) > 0).map((u) => u.id);
  if (participants.length < 2) return { ok: false, error: "Il faut au moins 2 participants pour le tirage" };
  return { ok: true, ideas, participants, absent: members.filter((u) => !count.get(u.id)), perPerson };
}

/** Lance le tirage. Renvoie false si un tirage existait déjà (deux personnes en même temps). */
export async function runDraw(groupId: number, year: number, check: Extract<DrawCheck, { ok: true }>) {
  const assignment = assignIdeas(check.ideas, check.participants, check.perPerson);
  try {
    await prisma.$transaction([
      prisma.noelDraw.create({ data: { groupId, year } }),
      ...[...assignment].map(([id, assigneeId]) => prisma.noelChallenge.update({ where: { id }, data: { assigneeId } })),
    ]);
  } catch (e) {
    if ((e as { code?: string })?.code === "P2002") return false;
    throw e;
  }
  await sendPush(check.participants, {
    title: "🎄 Le tirage des défis est fait !",
    body: `Découvre tes ${check.perPerson} défis secrets… et ne les montre à personne 🤫`,
    url: "/noel",
    tag: `noel-${groupId}-${year}`,
  });
  return true;
}

/** Tirage automatique dès que tous les membres du groupe ont proposé leurs idées */
export async function autoDrawIfComplete(groupId: number, year: number) {
  if (await getDraw(groupId, year)) return false;
  const check = await checkDraw(groupId, year);
  if (!check.ok || check.absent.length > 0) return false;
  return runDraw(groupId, year, check);
}

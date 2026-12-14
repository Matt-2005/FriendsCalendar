import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getGroup, getMe } from "@/lib/session";
import {
  NOEL_PER_PERSON_MAX,
  NOEL_PER_PERSON_MIN,
  autoDrawIfComplete,
  getDraw,
  groupIdeas,
  noelYear,
} from "@/lib/noel";

export const runtime = "nodejs";

// { perPerson } : nombre de défis par personne (admins du groupe, avant le tirage)
export async function PATCH(req: Request) {
  const me = await getMe();
  const group = await getGroup();
  if (!me || !group) return NextResponse.json({ error: "Non connecté" }, { status: 401 });
  if (!group.canManage) return NextResponse.json({ error: "Réservé aux admins du groupe" }, { status: 403 });

  const body = await req.json().catch(() => null);
  const perPerson = Number(body?.perPerson);
  if (!Number.isInteger(perPerson) || perPerson < NOEL_PER_PERSON_MIN || perPerson > NOEL_PER_PERSON_MAX) {
    return NextResponse.json({ error: `Entre ${NOEL_PER_PERSON_MIN} et ${NOEL_PER_PERSON_MAX} défis` }, { status: 400 });
  }

  const year = noelYear();
  if (await getDraw(group.id, year)) {
    return NextResponse.json({ error: "Le tirage est déjà fait : annule-le d'abord pour changer le nombre" }, { status: 409 });
  }

  // On ne descend pas sous ce que quelqu'un a déjà proposé (il faudrait choisir quelle idée jeter)
  const ideas = await groupIdeas(group.id, year);
  const count = new Map<number, number>();
  for (const i of ideas) count.set(i.authorId, (count.get(i.authorId) ?? 0) + 1);
  const tooMany = [...count].filter(([, c]) => c > perPerson).map(([id]) => id);
  if (tooMany.length) {
    const users = await prisma.user.findMany({ where: { id: { in: tooMany } }, select: { pseudo: true } });
    return NextResponse.json(
      {
        error: `${users.map((u) => u.pseudo).join(", ")} ${users.length > 1 ? "ont" : "a"} déjà proposé plus de ${perPerson} défi${perPerson > 1 ? "s" : ""}. Il faut d'abord en supprimer.`,
      },
      { status: 409 }
    );
  }

  await prisma.noelSetting.upsert({
    where: { groupId_year: { groupId: group.id, year } },
    create: { groupId: group.id, year, perPerson },
    update: { perPerson },
  });

  // En baissant le nombre, tout le monde a peut-être fini : tirage tout de suite
  const drawn = await autoDrawIfComplete(group.id, year).catch((e) => {
    console.error("Tirage auto (Noël):", e);
    return false;
  });
  return NextResponse.json({ perPerson, drawn });
}

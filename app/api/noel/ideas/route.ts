import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getGroup, getMe, isMemberOf } from "@/lib/session";
import { rateLimit, tooMany } from "@/lib/rateLimit";
import { NOEL_TEXT_MAX, NOEL_TEXT_MIN, autoDrawIfComplete, getDraw, getPerPerson, groupIdeas, noelOpen, noelYear } from "@/lib/noel";
import { findDuplicateIdea, sameText } from "@/lib/noelAi";

export const runtime = "nodejs";
export const maxDuration = 60;

// Proposer une idée de défi (Claude vérifie qu'elle n'existe pas déjà)
export async function POST(req: Request) {
  const me = await getMe();
  const group = await getGroup();
  if (!me || !group) return NextResponse.json({ error: "Non connecté" }, { status: 401 });
  if (!noelOpen()) return NextResponse.json({ error: "Le jeu de Noël est terminé" }, { status: 403 });
  if (!isMemberOf(me, group.id)) return NextResponse.json({ error: "Réservé aux membres du groupe" }, { status: 403 });

  // Chaque vérification coûte un appel à Claude : on évite les rafales
  const limit = rateLimit(`noel:${me.id}`, 15, 10 * 60 * 1000);
  if (!limit.ok) return tooMany(limit.retryAfterSec);

  const body = await req.json().catch(() => null);
  const text = String(body?.text ?? "").replace(/\s+/g, " ").trim();
  if (text.length < NOEL_TEXT_MIN) return NextResponse.json({ error: "Décris un peu plus ton défi" }, { status: 400 });
  if (text.length > NOEL_TEXT_MAX) return NextResponse.json({ error: `${NOEL_TEXT_MAX} caractères maximum` }, { status: 400 });

  const year = noelYear();
  if (await getDraw(group.id, year)) return NextResponse.json({ error: "Le tirage est déjà fait" }, { status: 409 });

  const [ideas, perPerson] = await Promise.all([groupIdeas(group.id, year), getPerPerson(group.id, year)]);
  if (ideas.filter((i) => i.authorId === me.id).length >= perPerson) {
    return NextResponse.json({ error: `Tu as déjà proposé tes ${perPerson} défis` }, { status: 409 });
  }

  const duplicate = (index: number) => {
    const mine = ideas[index].authorId === me.id;
    return NextResponse.json(
      {
        error: mine
          ? "Tu as déjà proposé un défi qui ressemble beaucoup à celui-là. Trouve autre chose !"
          : "Quelqu'un a déjà eu cette idée (ou presque) 👀 Trouve autre chose !",
        duplicate: true,
      },
      { status: 409 }
    );
  };

  const exact = ideas.findIndex((i) => sameText(i.text, text));
  if (exact >= 0) return duplicate(exact);

  const similar = await findDuplicateIdea(text, ideas.map((i) => i.text));
  if (similar !== null && similar >= 0) return duplicate(similar);

  const idea = await prisma.noelChallenge.create({
    data: { groupId: group.id, year, authorId: me.id, text },
    select: { id: true, text: true },
  });

  // Tout le monde a fini ? On tire au sort tout de suite
  const drawn = await autoDrawIfComplete(group.id, year).catch((e) => {
    console.error("Tirage auto (Noël):", e);
    return false;
  });

  return NextResponse.json({ idea, drawn, checked: similar !== null }, { status: 201 });
}

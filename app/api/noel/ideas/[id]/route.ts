import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getMeId } from "@/lib/session";
import { getDraw } from "@/lib/noel";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

// Retirer une de ses idées (avant le tirage seulement)
export async function DELETE(_req: Request, ctx: Ctx) {
  const meId = await getMeId();
  if (!meId) return NextResponse.json({ error: "Non connecté" }, { status: 401 });
  const id = Number((await ctx.params).id);
  const idea = Number.isInteger(id) ? await prisma.noelChallenge.findUnique({ where: { id } }) : null;
  if (!idea || idea.authorId !== meId) return NextResponse.json({ error: "Idée introuvable" }, { status: 404 });
  if (await getDraw(idea.groupId, idea.year)) return NextResponse.json({ error: "Le tirage est déjà fait" }, { status: 409 });
  await prisma.noelChallenge.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}

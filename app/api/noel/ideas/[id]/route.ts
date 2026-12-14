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

// { done: true|false } : celui qui a reçu le défi le valide (réussi sans se faire griller), ou annule
export async function PATCH(req: Request, ctx: Ctx) {
  const meId = await getMeId();
  if (!meId) return NextResponse.json({ error: "Non connecté" }, { status: 401 });
  const id = Number((await ctx.params).id);
  const idea = Number.isInteger(id) ? await prisma.noelChallenge.findUnique({ where: { id } }) : null;
  if (!idea || idea.assigneeId !== meId) return NextResponse.json({ error: "Défi introuvable" }, { status: 404 });
  const draw = await getDraw(idea.groupId, idea.year);
  if (!draw) return NextResponse.json({ error: "Pas encore de tirage" }, { status: 409 });
  if (draw.revealedAt) return NextResponse.json({ error: "Les défis sont révélés, les jeux sont faits !" }, { status: 409 });
  const body = await req.json().catch(() => null);
  const done = Boolean(body?.done);
  await prisma.noelChallenge.update({ where: { id }, data: { doneAt: done ? new Date() : null } });
  return NextResponse.json({ done });
}

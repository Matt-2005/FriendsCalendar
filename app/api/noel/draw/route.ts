import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getGroup, getMe } from "@/lib/session";
import { checkDraw, getDraw, noelYear, runDraw } from "@/lib/noel";

export const runtime = "nodejs";

/** Le tirage se gère par les admins du groupe (et le super admin) */
async function managerCtx() {
  const me = await getMe();
  const group = await getGroup();
  if (!me || !group) return { error: NextResponse.json({ error: "Non connecté" }, { status: 401 }) };
  if (!group.canManage) return { error: NextResponse.json({ error: "Réservé aux admins du groupe" }, { status: 403 }) };
  return { groupId: group.id, year: noelYear() };
}

// Lancer le tirage sans attendre ceux qui n'ont rien proposé
export async function POST() {
  const ctx = await managerCtx();
  if ("error" in ctx) return ctx.error;
  if (await getDraw(ctx.groupId, ctx.year)) return NextResponse.json({ error: "Le tirage est déjà fait" }, { status: 409 });
  const check = await checkDraw(ctx.groupId, ctx.year);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });
  if (!(await runDraw(ctx.groupId, ctx.year, check))) {
    return NextResponse.json({ error: "Le tirage est déjà fait" }, { status: 409 });
  }
  return NextResponse.json({ ok: true });
}

// { reveal: true } : après le repas, tout le monde voit qui avait quoi
export async function PATCH(req: Request) {
  const ctx = await managerCtx();
  if ("error" in ctx) return ctx.error;
  const body = await req.json().catch(() => null);
  const draw = await getDraw(ctx.groupId, ctx.year);
  if (!draw) return NextResponse.json({ error: "Pas encore de tirage" }, { status: 409 });
  await prisma.noelDraw.update({
    where: { groupId_year: { groupId: ctx.groupId, year: ctx.year } },
    data: { revealedAt: body?.reveal ? new Date() : null },
  });
  return NextResponse.json({ ok: true });
}

// Annuler le tirage (les idées restent, chacun peut à nouveau les modifier)
export async function DELETE() {
  const ctx = await managerCtx();
  if ("error" in ctx) return ctx.error;
  await prisma.$transaction([
    prisma.noelDraw.deleteMany({ where: { groupId: ctx.groupId, year: ctx.year } }),
    prisma.noelChallenge.updateMany({ where: { groupId: ctx.groupId, year: ctx.year }, data: { assigneeId: null, doneAt: null } }),
  ]);
  return NextResponse.json({ ok: true });
}

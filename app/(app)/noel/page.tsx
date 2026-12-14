import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isMemberOf, requireGroup } from "@/lib/session";
import { getNoelState, noelOpen } from "@/lib/noel";
import NoelView from "./NoelView";

export const metadata: Metadata = { title: "Défis de Noël" };

export default async function NoelPage() {
  const { me, group } = await requireGroup();
  // Onglet provisoire : seulement en décembre
  if (!noelOpen()) redirect("/events");
  const state = await getNoelState(group.id, me.id);
  return <NoelView state={state} meId={me.id} isMember={isMemberOf(me, group.id)} canManage={group.canManage} />;
}

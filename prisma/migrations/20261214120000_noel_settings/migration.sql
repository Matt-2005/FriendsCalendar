-- Jeu de Noël : nombre de défis par personne, choisi par les admins du groupe.
-- Écrite pour pouvoir être rejouée sans casse (IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS "public"."NoelSetting" (
    "groupId" INTEGER NOT NULL,
    "year" INTEGER NOT NULL,
    "perPerson" INTEGER NOT NULL DEFAULT 3,
    CONSTRAINT "NoelSetting_pkey" PRIMARY KEY ("groupId", "year")
);
ALTER TABLE "public"."NoelSetting" DROP CONSTRAINT IF EXISTS "NoelSetting_groupId_fkey";
ALTER TABLE "public"."NoelSetting" ADD CONSTRAINT "NoelSetting_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "public"."Group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

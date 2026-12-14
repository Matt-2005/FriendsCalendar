-- Jeu de Noël (provisoire) : défis proposés par les membres et tirage au sort.
-- Écrite pour pouvoir être rejouée sans casse (IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS "public"."NoelChallenge" (
    "id" SERIAL NOT NULL,
    "groupId" INTEGER NOT NULL,
    "year" INTEGER NOT NULL,
    "authorId" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "assigneeId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "NoelChallenge_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "NoelChallenge_groupId_year_idx" ON "public"."NoelChallenge"("groupId", "year");

ALTER TABLE "public"."NoelChallenge" DROP CONSTRAINT IF EXISTS "NoelChallenge_groupId_fkey";
ALTER TABLE "public"."NoelChallenge" ADD CONSTRAINT "NoelChallenge_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "public"."Group"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."NoelChallenge" DROP CONSTRAINT IF EXISTS "NoelChallenge_authorId_fkey";
ALTER TABLE "public"."NoelChallenge" ADD CONSTRAINT "NoelChallenge_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."NoelChallenge" DROP CONSTRAINT IF EXISTS "NoelChallenge_assigneeId_fkey";
ALTER TABLE "public"."NoelChallenge" ADD CONSTRAINT "NoelChallenge_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "public"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "public"."NoelDraw" (
    "groupId" INTEGER NOT NULL,
    "year" INTEGER NOT NULL,
    "drawnAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revealedAt" TIMESTAMP(3),
    CONSTRAINT "NoelDraw_pkey" PRIMARY KEY ("groupId", "year")
);
ALTER TABLE "public"."NoelDraw" DROP CONSTRAINT IF EXISTS "NoelDraw_groupId_fkey";
ALTER TABLE "public"."NoelDraw" ADD CONSTRAINT "NoelDraw_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "public"."Group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

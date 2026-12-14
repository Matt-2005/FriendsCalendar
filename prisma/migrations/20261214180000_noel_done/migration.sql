-- Jeu de Noël : un défi peut être validé (réussi sans se faire griller) par celui qui l'a reçu.
ALTER TABLE "public"."NoelChallenge" ADD COLUMN IF NOT EXISTS "doneAt" TIMESTAMP(3);

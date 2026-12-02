-- Motivos on the consultation, and the preventive fields their rules need.
ALTER TABLE "consultations"
  ADD COLUMN "reasons" "VisitReason"[] NOT NULL DEFAULT ARRAY[]::"VisitReason"[],
  ADD COLUMN "vaccines" TEXT,
  ADD COLUMN "antiparasitic" TEXT,
  ADD COLUMN "followUpDate" DATE;

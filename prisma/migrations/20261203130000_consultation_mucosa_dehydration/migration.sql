-- Mucous membrane color and dehydration band on the consultation (both optional).
CREATE TYPE "MucousMembraneColor" AS ENUM ('PINK', 'PALE_PINK', 'PALE', 'ICTERIC', 'CYANOTIC', 'CONGESTED');
CREATE TYPE "DehydrationLevel" AS ENUM ('UNDER_5', 'FROM_5_TO_6', 'FROM_7_TO_8', 'FROM_9_TO_11', 'FROM_12');

ALTER TABLE "consultations"
  ADD COLUMN "mucousMembranes" "MucousMembraneColor",
  ADD COLUMN "dehydration" "DehydrationLevel";

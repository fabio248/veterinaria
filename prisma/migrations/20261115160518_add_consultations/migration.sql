-- CreateEnum
CREATE TYPE "ConsultationStatus" AS ENUM ('DRAFT', 'CLOSED');

-- CreateTable
CREATE TABLE "consultations" (
    "id" TEXT NOT NULL,
    "status" "ConsultationStatus" NOT NULL DEFAULT 'DRAFT',
    "attendedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "chiefComplaint" TEXT,
    "subjective" TEXT,
    "objective" TEXT,
    "diagnosis" TEXT,
    "plan" TEXT,
    "weightKg" DOUBLE PRECISION,
    "temperatureC" DOUBLE PRECISION,
    "heartRateBpm" INTEGER,
    "respiratoryRateRpm" INTEGER,
    "capillaryRefillSec" DOUBLE PRECISION,
    "clinicalDataVersion" INTEGER NOT NULL DEFAULT 1,
    "physicalExam" JSONB,
    "extraData" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "patientId" TEXT NOT NULL,
    "veterinarianId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "updatedById" TEXT NOT NULL,

    CONSTRAINT "consultations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "consultations_patientId_attendedAt_idx" ON "consultations"("patientId", "attendedAt" DESC);

-- CreateIndex
CREATE INDEX "consultations_veterinarianId_attendedAt_idx" ON "consultations"("veterinarianId", "attendedAt" DESC);

-- AddForeignKey
ALTER TABLE "consultations" ADD CONSTRAINT "consultations_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consultations" ADD CONSTRAINT "consultations_veterinarianId_fkey" FOREIGN KEY ("veterinarianId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consultations" ADD CONSTRAINT "consultations_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consultations" ADD CONSTRAINT "consultations_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Hand-written guards (Prisma doesn't model CHECKs or triggers).
-- ---------------------------------------------------------------------------

-- Structural integrity. No clinical ranges on vitals: not confirmed yet.
-- JSON sections must be objects (or SQL NULL; Prisma.JsonNull is rejected).
ALTER TABLE "consultations"
  ADD CONSTRAINT "consultations_closed_at_matches_status"
    CHECK (("status" = 'CLOSED') = ("closedAt" IS NOT NULL)),
  ADD CONSTRAINT "consultations_version_positive"
    CHECK ("version" >= 1),
  ADD CONSTRAINT "consultations_clinical_data_version_positive"
    CHECK ("clinicalDataVersion" >= 1),
  ADD CONSTRAINT "consultations_physical_exam_is_object"
    CHECK ("physicalExam" IS NULL OR jsonb_typeof("physicalExam") = 'object'),
  ADD CONSTRAINT "consultations_extra_data_is_object"
    CHECK ("extraData" IS NULL OR jsonb_typeof("extraData") = 'object');

-- Update rules, checked in this order:
--   1. Every update bumps `version` by exactly one (optimistic lock; the
--      audited helpers always do, raw SQL must too).
--   2. A CLOSED consultation is read-only. Its only allowed update is a single
--      logical deactivation: deletedAt NULL -> set, version + 1 and the actor
--      in updatedById (NOT NULL + FK to users). Every other column, including
--      ones added later (compared via to_jsonb), must stay the same. deletedAt
--      and updatedAt are overwritten with the server's UTC time, so the
--      deactivation can't be back- or forward-dated. A closed consultation
--      can't be reopened, edited, reactivated or deactivated twice.
--   3. A deactivated consultation can't be closed (nor closed and deactivated
--      in the same statement). Closing an active DRAFT is otherwise untouched.
CREATE FUNCTION consultations_guard_update() RETURNS trigger AS $$
DECLARE
  deactivation_columns CONSTANT text[] := ARRAY['deletedAt', 'updatedAt', 'updatedById', 'version'];
BEGIN
  IF NEW."version" IS DISTINCT FROM OLD."version" + 1 THEN
    RAISE EXCEPTION 'consultations: version must go from % to % on update', OLD."version", OLD."version" + 1
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;

  IF OLD."status" = 'CLOSED' THEN
    IF OLD."deletedAt" IS NOT NULL
       OR NEW."deletedAt" IS NULL
       OR (to_jsonb(NEW) - deactivation_columns) IS DISTINCT FROM (to_jsonb(OLD) - deactivation_columns) THEN
      RAISE EXCEPTION 'consultations: closed consultation % is read-only; it can only be deactivated, once', OLD."id"
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    NEW."deletedAt" := now() AT TIME ZONE 'UTC';
    NEW."updatedAt" := NEW."deletedAt";
  ELSIF NEW."status" = 'CLOSED' AND (OLD."deletedAt" IS NOT NULL OR NEW."deletedAt" IS NOT NULL) THEN
    RAISE EXCEPTION 'consultations: deactivated consultation % can''t be closed', OLD."id"
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER consultations_guard_update
  BEFORE UPDATE ON "consultations"
  FOR EACH ROW EXECUTE FUNCTION consultations_guard_update();

-- Consultations are never hard-deleted (the Prisma client also refuses).
CREATE FUNCTION consultations_block_delete() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'consultations are never hard-deleted: % is not allowed', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER consultations_no_delete
  BEFORE DELETE ON "consultations"
  FOR EACH ROW EXECUTE FUNCTION consultations_block_delete();

CREATE TRIGGER consultations_no_truncate
  BEFORE TRUNCATE ON "consultations"
  FOR EACH STATEMENT EXECUTE FUNCTION consultations_block_delete();

-- Dynamic expediente (spec: agent-os/specs/2026-11-30-expediente-form-builder/spec.md).
-- Additive only: new enums values, tables and nullable columns. Nothing is dropped or rewritten.
-- CreateEnum
CREATE TYPE "FormScope" AS ENUM ('CONSULTATION', 'PATIENT');

-- CreateEnum
CREATE TYPE "FormVersionStatus" AS ENUM ('DRAFT', 'PUBLISHED');

-- AlterEnum
ALTER TYPE "PatientSpecies" ADD VALUE 'REPTILE';

-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'PUBLISH';

-- AlterTable
ALTER TABLE "patients" ADD COLUMN     "fieldValues" JSONB,
ADD COLUMN     "formVersionId" TEXT;

-- AlterTable
ALTER TABLE "consultations" ADD COLUMN     "fieldValues" JSONB,
ADD COLUMN     "formVersionId" TEXT,
ADD COLUMN     "visitId" TEXT;

-- CreateTable
CREATE TABLE "form_definitions" (
    "id" TEXT NOT NULL,
    "scope" "FormScope" NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdById" TEXT,
    "updatedById" TEXT,

    CONSTRAINT "form_definitions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "form_versions" (
    "id" TEXT NOT NULL,
    "formId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "status" "FormVersionStatus" NOT NULL DEFAULT 'DRAFT',
    "definition" JSONB NOT NULL,
    "publishedAt" TIMESTAMPTZ(3),
    "publishedById" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),
    "createdById" TEXT,
    "updatedById" TEXT,

    CONSTRAINT "form_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "form_field_keys" (
    "formId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "form_field_keys_pkey" PRIMARY KEY ("formId","key")
);

-- CreateIndex
CREATE UNIQUE INDEX "form_definitions_scope_key" ON "form_definitions"("scope");

-- CreateIndex
CREATE UNIQUE INDEX "form_versions_formId_number_key" ON "form_versions"("formId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "consultations_visitId_key" ON "consultations"("visitId");

-- AddForeignKey
ALTER TABLE "patients" ADD CONSTRAINT "patients_formVersionId_fkey" FOREIGN KEY ("formVersionId") REFERENCES "form_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consultations" ADD CONSTRAINT "consultations_formVersionId_fkey" FOREIGN KEY ("formVersionId") REFERENCES "form_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consultations" ADD CONSTRAINT "consultations_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "visits"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_definitions" ADD CONSTRAINT "form_definitions_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_definitions" ADD CONSTRAINT "form_definitions_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_versions" ADD CONSTRAINT "form_versions_formId_fkey" FOREIGN KEY ("formId") REFERENCES "form_definitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_versions" ADD CONSTRAINT "form_versions_publishedById_fkey" FOREIGN KEY ("publishedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_versions" ADD CONSTRAINT "form_versions_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_versions" ADD CONSTRAINT "form_versions_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_field_keys" ADD CONSTRAINT "form_field_keys_formId_fkey" FOREIGN KEY ("formId") REFERENCES "form_definitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Hand-written guards (Prisma doesn't model CHECKs, partial indexes or triggers).
-- ---------------------------------------------------------------------------

-- Values are always JSON objects keyed by field key (or SQL NULL).
ALTER TABLE "consultations"
  ADD CONSTRAINT "consultations_field_values_is_object"
    CHECK ("fieldValues" IS NULL OR jsonb_typeof("fieldValues") = 'object');
ALTER TABLE "patients"
  ADD CONSTRAINT "patients_field_values_is_object"
    CHECK ("fieldValues" IS NULL OR jsonb_typeof("fieldValues") = 'object');

ALTER TABLE "form_versions"
  ADD CONSTRAINT "form_versions_definition_is_object"
    CHECK (jsonb_typeof("definition") = 'object'),
  ADD CONSTRAINT "form_versions_published_at_matches_status"
    CHECK (("status" = 'PUBLISHED') = ("publishedAt" IS NOT NULL)),
  ADD CONSTRAINT "form_versions_number_positive"
    CHECK ("number" >= 1),
  ADD CONSTRAINT "form_versions_version_positive"
    CHECK ("version" >= 1),
  ADD CONSTRAINT "form_versions_published_not_deleted"
    CHECK ("status" = 'DRAFT' OR "deletedAt" IS NULL);

-- At most one open draft per form.
CREATE UNIQUE INDEX "form_versions_one_open_draft"
  ON "form_versions" ("formId")
  WHERE "status" = 'DRAFT' AND "deletedAt" IS NULL;

-- Update rules for form versions:
--   1. A PUBLISHED version is immutable: records point at it to be read with
--      the labels they were captured with.
--   2. A discarded draft (deletedAt set) can't be edited or published.
--   3. Every update of a draft bumps `version` by exactly one (optimistic lock).
CREATE FUNCTION form_versions_guard_update() RETURNS trigger AS $$
BEGIN
  IF OLD."status" = 'PUBLISHED' THEN
    RAISE EXCEPTION 'form_versions: published version % is immutable', OLD."id"
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD."deletedAt" IS NOT NULL THEN
    RAISE EXCEPTION 'form_versions: discarded draft % is read-only', OLD."id"
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW."version" IS DISTINCT FROM OLD."version" + 1 THEN
    RAISE EXCEPTION 'form_versions: version must go from % to % on update', OLD."version", OLD."version" + 1
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW."formId" IS DISTINCT FROM OLD."formId" OR NEW."number" IS DISTINCT FROM OLD."number" THEN
    RAISE EXCEPTION 'form_versions: form and number of % are immutable', OLD."id"
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER form_versions_guard_update
  BEFORE UPDATE ON "form_versions"
  FOR EACH ROW EXECUTE FUNCTION form_versions_guard_update();

-- Forms, versions and field keys are never hard-deleted; field keys never change.
CREATE FUNCTION forms_block_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '%: % is not allowed', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER form_definitions_no_delete BEFORE DELETE ON "form_definitions"
  FOR EACH ROW EXECUTE FUNCTION forms_block_change();
CREATE TRIGGER form_definitions_no_truncate BEFORE TRUNCATE ON "form_definitions"
  FOR EACH STATEMENT EXECUTE FUNCTION forms_block_change();
CREATE TRIGGER form_versions_no_delete BEFORE DELETE ON "form_versions"
  FOR EACH ROW EXECUTE FUNCTION forms_block_change();
CREATE TRIGGER form_versions_no_truncate BEFORE TRUNCATE ON "form_versions"
  FOR EACH STATEMENT EXECUTE FUNCTION forms_block_change();
CREATE TRIGGER form_field_keys_insert_only BEFORE UPDATE OR DELETE ON "form_field_keys"
  FOR EACH ROW EXECUTE FUNCTION forms_block_change();
CREATE TRIGGER form_field_keys_no_truncate BEFORE TRUNCATE ON "form_field_keys"
  FOR EACH STATEMENT EXECUTE FUNCTION forms_block_change();

-- Identity of a consultation is immutable after creation.
--
-- Additive: replaces the body of consultations_guard_update() (created in
-- 20261115160518_add_consultations) with the same rules plus one new check.
-- The trigger itself, the delete / truncate guards and every CHECK constraint
-- are left as they are. No table or column changes, so schema.prisma is
-- unchanged.
--
-- New rule (checked right after the version rule, before the status rules):
--   On EVERY update, in any status (DRAFT included), these columns must stay
--   the same: "veterinarianId" (responsible veterinarian), "patientId",
--   "createdById" and "createdAt". Collaborative editing of drafts changes
--   "updatedById" (the actor) only; the responsible veterinarian and the
--   authorship of the record never move.
--
-- Unchanged rules (copied verbatim from the original function):
--   1. Every update bumps `version` by exactly one.
--   2. A CLOSED consultation is read-only; its only allowed update is a single
--      logical deactivation, stamped with the server's UTC time.
--   3. A deactivated consultation can't be closed.
--
-- Note: the foreign keys on these columns are ON UPDATE CASCADE. A cascaded
-- change of a user's or patient's primary key was already rejected by rule 1
-- (it doesn't bump the version); it is now also rejected by the new rule.
-- Primary keys are UUIDs and are never updated by the application.
CREATE OR REPLACE FUNCTION consultations_guard_update() RETURNS trigger AS $$
DECLARE
  deactivation_columns CONSTANT text[] := ARRAY['deletedAt', 'updatedAt', 'updatedById', 'version'];
BEGIN
  IF NEW."version" IS DISTINCT FROM OLD."version" + 1 THEN
    RAISE EXCEPTION 'consultations: version must go from % to % on update', OLD."version", OLD."version" + 1
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;

  IF NEW."veterinarianId" IS DISTINCT FROM OLD."veterinarianId"
     OR NEW."patientId" IS DISTINCT FROM OLD."patientId"
     OR NEW."createdById" IS DISTINCT FROM OLD."createdById"
     OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt" THEN
    RAISE EXCEPTION 'consultations: identity of consultation % is immutable (veterinarianId, patientId, createdById, createdAt)', OLD."id"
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

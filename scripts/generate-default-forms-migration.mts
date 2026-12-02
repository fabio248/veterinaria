/**
 * Prints the SQL of prisma/migrations/20261204120100_seed_default_forms from
 * src/modules/forms/definition/default-forms.ts. Run once when the migration
 * was written; kept so the test in default-forms.test.ts can prove the two
 * still match. Never re-run it to change live forms: published versions are
 * immutable, admins change forms in the builder.
 *
 *   npx tsx scripts/generate-default-forms-migration.mts > prisma/migrations/20261204120100_seed_default_forms/migration.sql
 */
import { renderDefaultFormsMigration } from "../src/modules/forms/definition/default-forms-sql";

process.stdout.write(renderDefaultFormsMigration());

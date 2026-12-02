-- AlterTable
ALTER TABLE "queue_entries" ADD COLUMN "attendingById" TEXT;

-- AddForeignKey
ALTER TABLE "queue_entries" ADD CONSTRAINT "queue_entries_attendingById_fkey" FOREIGN KEY ("attendingById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill: until now whoever started a consultation was the one attending it.
UPDATE "queue_entries" SET "attendingById" = "startedById" WHERE "startedById" IS NOT NULL;

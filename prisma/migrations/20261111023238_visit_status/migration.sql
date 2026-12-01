-- CreateEnum
CREATE TYPE "VisitStatus" AS ENUM ('IN_PROGRESS', 'COMPLETED');

-- AlterTable
ALTER TABLE "visits" ADD COLUMN     "status" "VisitStatus" NOT NULL DEFAULT 'IN_PROGRESS';

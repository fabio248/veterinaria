-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- Trigram search on normalized names (people.nameNorm, patients.nameNorm).
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- CreateEnum
CREATE TYPE "PatientSpecies" AS ENUM ('DOG', 'CAT', 'BIRD', 'RABBIT', 'OTHER');

-- CreateEnum
CREATE TYPE "PatientSex" AS ENUM ('MALE', 'FEMALE', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "VisitReason" AS ENUM ('CONSULTATION', 'VACCINATION', 'DEWORMING', 'PRE_SURGICAL', 'FOLLOW_UP', 'SURGERY');

-- CreateEnum
CREATE TYPE "QueueStatus" AS ENUM ('WAITING', 'CALLED', 'IN_CONSULTATION', 'DONE', 'NO_SHOW', 'CANCELLED');

-- CreateEnum
CREATE TYPE "QueueCancelReason" AS ENUM ('REGISTERED_BY_MISTAKE', 'LEFT', 'DUPLICATE', 'PATIENT_DELETED');

-- CreateEnum
CREATE TYPE "QueueEventType" AS ENUM ('CREATED', 'CALLED', 'STARTED', 'RELEASED', 'FINISHED', 'NO_SHOW', 'REINSTATED', 'CANCELLED', 'RESTORED', 'MOVED_UP', 'MOVED_DOWN', 'MOVED_TOP', 'EMERGENCY_ON', 'EMERGENCY_OFF', 'EDITED');

-- CreateEnum
CREATE TYPE "AppointmentStatus" AS ENUM ('SCHEDULED', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'NO_SHOW');

-- CreateTable
CREATE TABLE "people" (
    "id" TEXT NOT NULL,
    "firstNames" TEXT NOT NULL,
    "lastNames" TEXT NOT NULL,
    "nameNorm" TEXT NOT NULL,
    "dui" CHAR(9),
    "phone" TEXT,
    "email" TEXT,
    "address" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),
    "createdById" TEXT NOT NULL,
    "updatedById" TEXT,

    CONSTRAINT "people_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patients" (
    "id" TEXT NOT NULL,
    "fileNumber" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameNorm" TEXT NOT NULL,
    "species" "PatientSpecies" NOT NULL,
    "speciesOther" TEXT,
    "sex" "PatientSex" NOT NULL DEFAULT 'UNKNOWN',
    "breed" TEXT,
    "birthDate" DATE,
    "birthDateEstimated" BOOLEAN NOT NULL DEFAULT false,
    "weightKg" DOUBLE PRECISION,
    "photoUrl" TEXT,
    "ownerId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),
    "createdById" TEXT NOT NULL,
    "updatedById" TEXT,
    "deletedById" TEXT,

    CONSTRAINT "patients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "file_number_counters" (
    "year" INTEGER NOT NULL,
    "lastValue" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "file_number_counters_pkey" PRIMARY KEY ("year")
);

-- CreateTable
CREATE TABLE "clinic_days" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "lastTurnNumber" INTEGER NOT NULL DEFAULT 0,
    "closedAt" TIMESTAMPTZ(3),

    CONSTRAINT "clinic_days_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "queue_entries" (
    "id" TEXT NOT NULL,
    "clinicDayId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "broughtById" TEXT NOT NULL,
    "turnNumber" INTEGER NOT NULL,
    "sortKey" INTEGER NOT NULL,
    "isEmergency" BOOLEAN NOT NULL DEFAULT false,
    "reasons" "VisitReason"[] DEFAULT ARRAY[]::"VisitReason"[],
    "note" TEXT,
    "status" "QueueStatus" NOT NULL DEFAULT 'WAITING',
    "arrivedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "calledAt" TIMESTAMPTZ(3),
    "calledById" TEXT,
    "startedAt" TIMESTAMPTZ(3),
    "startedById" TEXT,
    "closedAt" TIMESTAMPTZ(3),
    "noShowAuto" BOOLEAN NOT NULL DEFAULT false,
    "cancelReason" "QueueCancelReason",
    "clientRequestId" TEXT,
    "createdById" TEXT NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "queue_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "queue_events" (
    "id" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "type" "QueueEventType" NOT NULL,
    "actorId" TEXT,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "queue_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "visits" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "queueEntryId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT NOT NULL,

    CONSTRAINT "visits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointments" (
    "id" TEXT NOT NULL,
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "AppointmentStatus" NOT NULL DEFAULT 'SCHEDULED',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "patientId" TEXT NOT NULL,

    CONSTRAINT "appointments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "medical_records" (
    "id" TEXT NOT NULL,
    "diagnosis" TEXT NOT NULL,
    "treatment" TEXT,
    "weightKg" DOUBLE PRECISION,
    "temperature" DOUBLE PRECISION,
    "attachments" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "patientId" TEXT NOT NULL,
    "appointmentId" TEXT,

    CONSTRAINT "medical_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "people_dui_key" ON "people"("dui");

-- CreateIndex
CREATE INDEX "people_nameNorm_idx" ON "people" USING GIN ("nameNorm" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "people_phone_idx" ON "people"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "patients_fileNumber_key" ON "patients"("fileNumber");

-- CreateIndex
CREATE INDEX "patients_ownerId_idx" ON "patients"("ownerId");

-- CreateIndex
CREATE INDEX "patients_nameNorm_idx" ON "patients" USING GIN ("nameNorm" gin_trgm_ops);

-- CreateIndex
CREATE UNIQUE INDEX "clinic_days_date_key" ON "clinic_days"("date");

-- CreateIndex
CREATE UNIQUE INDEX "queue_entries_clientRequestId_key" ON "queue_entries"("clientRequestId");

-- CreateIndex
CREATE INDEX "queue_entries_clinicDayId_status_idx" ON "queue_entries"("clinicDayId", "status");

-- CreateIndex
CREATE INDEX "queue_entries_patientId_arrivedAt_idx" ON "queue_entries"("patientId", "arrivedAt" DESC);

-- CreateIndex
CREATE INDEX "queue_entries_broughtById_idx" ON "queue_entries"("broughtById");

-- CreateIndex
CREATE UNIQUE INDEX "queue_entries_clinicDayId_turnNumber_key" ON "queue_entries"("clinicDayId", "turnNumber");

-- CreateIndex
CREATE INDEX "queue_events_entryId_at_idx" ON "queue_events"("entryId", "at");

-- CreateIndex
CREATE UNIQUE INDEX "visits_queueEntryId_key" ON "visits"("queueEntryId");

-- CreateIndex
CREATE INDEX "visits_patientId_createdAt_idx" ON "visits"("patientId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "appointments_patientId_idx" ON "appointments"("patientId");

-- CreateIndex
CREATE INDEX "appointments_scheduledAt_idx" ON "appointments"("scheduledAt");

-- CreateIndex
CREATE UNIQUE INDEX "medical_records_appointmentId_key" ON "medical_records"("appointmentId");

-- CreateIndex
CREATE INDEX "medical_records_patientId_idx" ON "medical_records"("patientId");

-- AddForeignKey
ALTER TABLE "patients" ADD CONSTRAINT "patients_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "people"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "queue_entries" ADD CONSTRAINT "queue_entries_clinicDayId_fkey" FOREIGN KEY ("clinicDayId") REFERENCES "clinic_days"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "queue_entries" ADD CONSTRAINT "queue_entries_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "queue_entries" ADD CONSTRAINT "queue_entries_broughtById_fkey" FOREIGN KEY ("broughtById") REFERENCES "people"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "queue_events" ADD CONSTRAINT "queue_events_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "queue_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visits" ADD CONSTRAINT "visits_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visits" ADD CONSTRAINT "visits_queueEntryId_fkey" FOREIGN KEY ("queueEntryId") REFERENCES "queue_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medical_records" ADD CONSTRAINT "medical_records_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medical_records" ADD CONSTRAINT "medical_records_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "appointments"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- CreateEnum
CREATE TYPE "ReminderChannel" AS ENUM ('SMS', 'WHATSAPP', 'AUCUN');

-- CreateEnum
CREATE TYPE "ReminderKind" AS ENUM ('RDV', 'INJECTION', 'DECLENCHEMENT', 'HCG');

-- CreateEnum
CREATE TYPE "ReminderStatus" AS ENUM ('PLANIFIE', 'EN_COURS', 'ENVOYE', 'ECHEC', 'ANNULE', 'IGNORE');

-- AlterTable
ALTER TABLE "Clinic" ADD COLUMN     "injectionHour" INTEGER NOT NULL DEFAULT 20,
ADD COLUMN     "reminderDiscreet" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "reminderEveHour" INTEGER NOT NULL DEFAULT 18,
ADD COLUMN     "remindersEnabled" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "Patient" ADD COLUMN     "lang" TEXT NOT NULL DEFAULT 'ht',
ADD COLUMN     "reminderChannel" "ReminderChannel" NOT NULL DEFAULT 'SMS';

-- CreateTable
CREATE TABLE "Reminder" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "kind" "ReminderKind" NOT NULL,
    "patientId" TEXT NOT NULL,
    "dossierId" TEXT,
    "sourceId" TEXT NOT NULL,
    "eventAt" TIMESTAMP(3) NOT NULL,
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "channel" "ReminderChannel" NOT NULL,
    "to" TEXT,
    "body" TEXT NOT NULL,
    "status" "ReminderStatus" NOT NULL DEFAULT 'PLANIFIE',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "sentAt" TIMESTAMP(3),
    "sentVia" "ReminderChannel",
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Reminder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Reminder_clinicId_status_scheduledAt_idx" ON "Reminder"("clinicId", "status", "scheduledAt");

-- CreateIndex
CREATE INDEX "Reminder_patientId_idx" ON "Reminder"("patientId");

-- CreateIndex
CREATE UNIQUE INDEX "Reminder_clinicId_key_key" ON "Reminder"("clinicId", "key");

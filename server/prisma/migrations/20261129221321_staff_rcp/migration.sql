-- CreateEnum
CREATE TYPE "MeetingStatus" AS ENUM ('PLANIFIEE', 'CLOSE');

-- CreateEnum
CREATE TYPE "StaffDecisionType" AS ENUM ('POURSUIVRE', 'CHANGER_PROTOCOLE', 'BILAN_COMPLEMENTAIRE', 'TRANSFERT_DEUX_EMBRYONS', 'PGT', 'DON_OVOCYTES', 'DON_SPERME', 'ARRET_PRISE_EN_CHARGE', 'AUTRE');

-- CreateEnum
CREATE TYPE "StaffCaseStatus" AS ENUM ('A_DISCUTER', 'DECIDE', 'REPORTE');

-- CreateTable
CREATE TABLE "StaffMeeting" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "title" TEXT NOT NULL,
    "status" "MeetingStatus" NOT NULL DEFAULT 'PLANIFIEE',
    "attendeeIds" TEXT[],
    "closedAt" TIMESTAMP(3),
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffMeeting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffCase" (
    "id" TEXT NOT NULL,
    "meetingId" TEXT NOT NULL,
    "dossierId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "StaffCaseStatus" NOT NULL DEFAULT 'A_DISCUTER',
    "decisionType" "StaffDecisionType",
    "decision" TEXT,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "carriedFromId" TEXT,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffCase_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StaffMeeting_clinicId_scheduledAt_idx" ON "StaffMeeting"("clinicId", "scheduledAt");

-- CreateIndex
CREATE INDEX "StaffCase_dossierId_idx" ON "StaffCase"("dossierId");

-- CreateIndex
CREATE UNIQUE INDEX "StaffCase_meetingId_dossierId_key" ON "StaffCase"("meetingId", "dossierId");

-- AddForeignKey
ALTER TABLE "StaffCase" ADD CONSTRAINT "StaffCase_meetingId_fkey" FOREIGN KEY ("meetingId") REFERENCES "StaffMeeting"("id") ON DELETE CASCADE ON UPDATE CASCADE;

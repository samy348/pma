-- CreateEnum
CREATE TYPE "AdverseType" AS ENUM ('HSO', 'COMPLICATION_PONCTION', 'INFECTION', 'INCIDENT_CUVE', 'ERREUR_ATTRIBUTION', 'PERTE_ECHANTILLON', 'AUTRE');

-- CreateEnum
CREATE TYPE "AdverseSeverity" AS ENUM ('GRAVE', 'MODERE', 'MINEUR');

-- CreateEnum
CREATE TYPE "AdverseStatus" AS ENUM ('DECLARE', 'EN_ANALYSE', 'CLOS');

-- CreateTable
CREATE TABLE "PregnancyEcho" (
    "id" TEXT NOT NULL,
    "cycleId" TEXT NOT NULL,
    "performedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sacs" INTEGER NOT NULL,
    "embryos" INTEGER NOT NULL,
    "heartbeat" BOOLEAN NOT NULL,
    "crlMm" DECIMAL(5,1),
    "bpm" INTEGER,
    "location" TEXT NOT NULL DEFAULT 'INTRA_UTERINE',
    "notes" TEXT,
    "authorId" TEXT NOT NULL,

    CONSTRAINT "PregnancyEcho_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SpermAnalysis" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "dossierId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "cycleId" TEXT,
    "collectedAt" TIMESTAMP(3) NOT NULL,
    "abstinenceDays" INTEGER,
    "volumeMl" DECIMAL(4,1) NOT NULL,
    "concentration" DECIMAL(6,2) NOT NULL,
    "progressivePct" INTEGER NOT NULL,
    "totalMotilityPct" INTEGER,
    "normalFormsPct" INTEGER,
    "vitalityPct" INTEGER,
    "tmsMillions" DECIMAL(6,2),
    "preparation" TEXT,
    "conclusion" TEXT NOT NULL,
    "witnessEventId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SpermAnalysis_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdverseEvent" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "type" "AdverseType" NOT NULL,
    "severity" "AdverseSeverity" NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "dossierId" TEXT,
    "description" TEXT NOT NULL,
    "immediateActions" TEXT,
    "status" "AdverseStatus" NOT NULL DEFAULT 'DECLARE',
    "reportDueAt" TIMESTAMP(3),
    "reportedAt" TIMESTAMP(3),
    "reportReference" TEXT,
    "rootCause" TEXT,
    "correctiveActions" TEXT,
    "closedAt" TIMESTAMP(3),
    "authorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdverseEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PregnancyEcho_cycleId_performedAt_idx" ON "PregnancyEcho"("cycleId", "performedAt");

-- CreateIndex
CREATE INDEX "SpermAnalysis_clinicId_dossierId_idx" ON "SpermAnalysis"("clinicId", "dossierId");

-- CreateIndex
CREATE INDEX "AdverseEvent_clinicId_status_idx" ON "AdverseEvent"("clinicId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "AdverseEvent_clinicId_number_key" ON "AdverseEvent"("clinicId", "number");

-- AddForeignKey
ALTER TABLE "PregnancyEcho" ADD CONSTRAINT "PregnancyEcho_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "Cycle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

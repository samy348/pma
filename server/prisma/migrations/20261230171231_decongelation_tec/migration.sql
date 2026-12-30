-- CreateEnum
CREATE TYPE "ThawStatus" AS ENUM ('EN_COURS', 'SURVIE', 'ECHEC');

-- CreateEnum
CREATE TYPE "ThawSurvival" AS ENUM ('INTACT', 'PARTIEL', 'DEGENERE');

-- CreateEnum
CREATE TYPE "Reexpansion" AS ENUM ('COMPLETE', 'PARTIELLE', 'ABSENTE');

-- CreateTable
CREATE TABLE "Thaw" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "cycleId" TEXT NOT NULL,
    "dossierId" TEXT NOT NULL,
    "strawId" TEXT NOT NULL,
    "operatorId" TEXT NOT NULL,
    "steps" JSONB NOT NULL DEFAULT '[]',
    "status" "ThawStatus" NOT NULL DEFAULT 'EN_COURS',
    "survival" "ThawSurvival",
    "damage" INTEGER,
    "reexpansion" "Reexpansion",
    "note" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "assessedAt" TIMESTAMP(3),
    "assessedById" TEXT,
    "exitWitnessId" TEXT NOT NULL,
    "assessWitnessId" TEXT,

    CONSTRAINT "Thaw_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Thaw_strawId_key" ON "Thaw"("strawId");

-- CreateIndex
CREATE INDEX "Thaw_clinicId_startedAt_idx" ON "Thaw"("clinicId", "startedAt");

-- CreateIndex
CREATE INDEX "Thaw_cycleId_idx" ON "Thaw"("cycleId");

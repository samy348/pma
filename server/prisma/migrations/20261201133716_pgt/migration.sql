-- CreateEnum
CREATE TYPE "PgtIndication" AS ENUM ('PGT_A', 'PGT_M', 'PGT_SR');

-- CreateEnum
CREATE TYPE "PgtStatus" AS ENUM ('BIOPSIE', 'ENVOYE', 'RESULTAT');

-- CreateEnum
CREATE TYPE "PgtResult" AS ENUM ('EUPLOIDE', 'ANEUPLOIDE', 'MOSAIQUE', 'INDEMNE', 'ATTEINT', 'NON_CONCLUANT');

-- AlterEnum
ALTER TYPE "ConsentType" ADD VALUE 'PGT';

-- CreateTable
CREATE TABLE "PgtShipment" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "lab" TEXT NOT NULL,
    "carrier" TEXT,
    "tracking" TEXT,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" TEXT NOT NULL,

    CONSTRAINT "PgtShipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PgtBiopsy" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "cycleId" TEXT NOT NULL,
    "embryoId" TEXT NOT NULL,
    "dossierId" TEXT NOT NULL,
    "tubeCode" TEXT NOT NULL,
    "indication" "PgtIndication" NOT NULL,
    "cells" INTEGER NOT NULL,
    "biopsiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "operatorId" TEXT NOT NULL,
    "witnessEventId" TEXT NOT NULL,
    "strawId" TEXT,
    "shipmentId" TEXT,
    "status" "PgtStatus" NOT NULL DEFAULT 'BIOPSIE',
    "result" "PgtResult",
    "resultDetail" TEXT,
    "resultAt" TIMESTAMP(3),
    "resultById" TEXT,

    CONSTRAINT "PgtBiopsy_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PgtShipment_clinicId_number_key" ON "PgtShipment"("clinicId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "PgtBiopsy_embryoId_key" ON "PgtBiopsy"("embryoId");

-- CreateIndex
CREATE UNIQUE INDEX "PgtBiopsy_strawId_key" ON "PgtBiopsy"("strawId");

-- CreateIndex
CREATE INDEX "PgtBiopsy_dossierId_idx" ON "PgtBiopsy"("dossierId");

-- CreateIndex
CREATE UNIQUE INDEX "PgtBiopsy_clinicId_tubeCode_key" ON "PgtBiopsy"("clinicId", "tubeCode");

-- AddForeignKey
ALTER TABLE "PgtBiopsy" ADD CONSTRAINT "PgtBiopsy_shipmentId_fkey" FOREIGN KEY ("shipmentId") REFERENCES "PgtShipment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

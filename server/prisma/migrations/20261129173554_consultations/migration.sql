-- CreateEnum
CREATE TYPE "ConsultType" AS ENUM ('PREMIERE', 'SUIVI', 'ANNONCE', 'PRE_ANESTHESIE', 'PSYCHOLOGUE', 'TELECONSULTATION', 'AUTRE');

-- CreateEnum
CREATE TYPE "ConsultStatus" AS ENUM ('BROUILLON', 'SIGNEE');

-- CreateTable
CREATE TABLE "Consultation" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "dossierId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "type" "ConsultType" NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "motif" TEXT NOT NULL,
    "history" TEXT,
    "vitals" JSONB,
    "exam" TEXT,
    "conclusion" TEXT,
    "plan" TEXT,
    "nextVisitAt" TIMESTAMP(3),
    "status" "ConsultStatus" NOT NULL DEFAULT 'BROUILLON',
    "signedAt" TIMESTAMP(3),
    "amendsId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Consultation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Consultation_clinicId_dossierId_at_idx" ON "Consultation"("clinicId", "dossierId", "at");

-- CreateIndex
CREATE INDEX "Consultation_patientId_at_idx" ON "Consultation"("patientId", "at");

-- AddForeignKey
ALTER TABLE "Consultation" ADD CONSTRAINT "Consultation_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Consultation" ADD CONSTRAINT "Consultation_dossierId_fkey" FOREIGN KEY ("dossierId") REFERENCES "Dossier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Consultation" ADD CONSTRAINT "Consultation_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Consultation" ADD CONSTRAINT "Consultation_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Consultation" ADD CONSTRAINT "Consultation_amendsId_fkey" FOREIGN KEY ("amendsId") REFERENCES "Consultation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateEnum
CREATE TYPE "ConsentDecision" AS ENUM ('MAINTIEN_PROJET', 'DON_COUPLE', 'DON_RECHERCHE', 'ARRET_CONSERVATION');

-- AlterTable
ALTER TABLE "Clinic" ADD COLUMN     "reflectionDays" INTEGER NOT NULL DEFAULT 90;

-- AlterTable
ALTER TABLE "Consent" ADD COLUMN     "channel" TEXT,
ADD COLUMN     "confirmsId" TEXT,
ADD COLUMN     "decision" "ConsentDecision",
ADD COLUMN     "notBefore" TIMESTAMP(3),
ADD COLUMN     "refusedReason" TEXT,
ADD COLUMN     "sentAt" TIMESTAMP(3),
ADD COLUMN     "signerIds" TEXT[];

-- AlterTable
ALTER TABLE "WitnessEvent" ADD COLUMN     "witnessVerified" BOOLEAN NOT NULL DEFAULT false;

-- AddForeignKey
ALTER TABLE "Consent" ADD CONSTRAINT "Consent_confirmsId_fkey" FOREIGN KEY ("confirmsId") REFERENCES "Consent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

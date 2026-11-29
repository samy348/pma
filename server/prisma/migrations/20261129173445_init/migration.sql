-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'MEDECIN', 'EMBRYOLOGISTE', 'COORDINATRICE', 'ACCUEIL', 'DIRECTION');

-- CreateEnum
CREATE TYPE "Sex" AS ENUM ('F', 'M');

-- CreateEnum
CREATE TYPE "ProjectType" AS ENUM ('COUPLE', 'COUPLE_FEMMES', 'FEMME_SEULE', 'PRESERVATION');

-- CreateEnum
CREATE TYPE "DossierStatus" AS ENUM ('ACTIF', 'CLOS');

-- CreateEnum
CREATE TYPE "Technique" AS ENUM ('FIV', 'ICSI', 'TEC', 'IIU', 'FIV_DO', 'PRESERVATION');

-- CreateEnum
CREATE TYPE "Stage" AS ENUM ('BILAN', 'STIMULATION', 'DECLENCHEMENT', 'PONCTION', 'CULTURE', 'TRANSFERT', 'ATTENTE_HCG', 'GROSSESSE', 'CLOS');

-- CreateEnum
CREATE TYPE "Outcome" AS ENUM ('GROSSESSE_EVOLUTIVE', 'FAUSSE_COUCHE', 'GEU', 'NEGATIF', 'ANNULE', 'FREEZE_ALL', 'NAISSANCE');

-- CreateEnum
CREATE TYPE "EmbryoFate" AS ENUM ('CULTURE', 'TRANSFERT', 'VITRIFIER', 'BIOPSIE', 'ARRET');

-- CreateEnum
CREATE TYPE "TankStatus" AS ENUM ('ACTIVE', 'QUARANTAINE', 'SECOURS', 'HORS_SERVICE');

-- CreateEnum
CREATE TYPE "StrawType" AS ENUM ('EMBRYON', 'OVOCYTE', 'SPERME', 'TISSU');

-- CreateEnum
CREATE TYPE "StrawStatus" AS ENUM ('STOCKEE', 'DECONGELEE', 'DETRUITE', 'TRANSFEREE');

-- CreateEnum
CREATE TYPE "ConsentType" AS ENUM ('PRISE_EN_CHARGE', 'ICSI', 'CONSERVATION', 'DEVENIR_EMBRYONS', 'DON');

-- CreateEnum
CREATE TYPE "ConsentStatus" AS ENUM ('A_RECUEILLIR', 'ENVOYE', 'SIGNE', 'EXPIRE', 'REFUSE');

-- CreateEnum
CREATE TYPE "ActType" AS ENUM ('CONSULTATION', 'ECHO', 'PONCTION', 'TRANSFERT', 'IIU', 'STAFF', 'AUTRE');

-- CreateEnum
CREATE TYPE "ApptStatus" AS ENUM ('PREVU', 'EN_COURS', 'TERMINE', 'ANNULE', 'ABSENT');

-- CreateEnum
CREATE TYPE "Currency" AS ENUM ('HTG', 'USD');

-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('BROUILLON', 'EMISE', 'PARTIELLE', 'PAYEE', 'ANNULEE');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('ESPECES', 'MOBILE_MONEY', 'CARTE', 'VIREMENT', 'CHEQUE', 'ASSURANCE');

-- CreateTable
CREATE TABLE "Clinic" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "country" TEXT NOT NULL DEFAULT 'HT',
    "currency" "Currency" NOT NULL DEFAULT 'HTG',
    "timezone" TEXT NOT NULL DEFAULT 'America/Port-au-Prince',
    "locale" TEXT NOT NULL DEFAULT 'fr-HT',
    "address" TEXT,
    "phone" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Clinic_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Counter" (
    "clinicId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Counter_pkey" PRIMARY KEY ("clinicId","key")
);

-- CreateTable
CREATE TABLE "Patient" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "birthDate" DATE NOT NULL,
    "sex" "Sex" NOT NULL,
    "bloodGroup" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "idDocType" TEXT,
    "idDocNo" TEXT,
    "address" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Patient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Dossier" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "projectType" "ProjectType" NOT NULL,
    "womanId" TEXT NOT NULL,
    "partnerId" TEXT,
    "referentId" TEXT,
    "indication" TEXT,
    "amh" DECIMAL(5,2),
    "cfa" INTEGER,
    "bmi" DECIMAL(4,1),
    "status" "DossierStatus" NOT NULL DEFAULT 'ACTIF',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Dossier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Cycle" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "dossierId" TEXT NOT NULL,
    "attempt" INTEGER NOT NULL,
    "technique" "Technique" NOT NULL,
    "protocol" TEXT NOT NULL,
    "stage" "Stage" NOT NULL DEFAULT 'BILAN',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "triggerAt" TIMESTAMP(3),
    "triggerDrug" TEXT,
    "opuAt" TIMESTAMP(3),
    "oocytes" INTEGER,
    "transferAt" TIMESTAMP(3),
    "outcome" "Outcome",
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Cycle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Scan" (
    "id" TEXT NOT NULL,
    "cycleId" TEXT NOT NULL,
    "day" INTEGER NOT NULL,
    "performedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "right" INTEGER[],
    "left" INTEGER[],
    "e2" INTEGER,
    "lh" DECIMAL(5,2),
    "p4" DECIMAL(5,2),
    "endometrium" DECIMAL(4,1),
    "fshDose" INTEGER,
    "authorId" TEXT NOT NULL,

    CONSTRAINT "Scan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HcgResult" (
    "id" TEXT NOT NULL,
    "cycleId" TEXT NOT NULL,
    "takenAt" TIMESTAMP(3) NOT NULL,
    "value" DECIMAL(10,1) NOT NULL,

    CONSTRAINT "HcgResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Embryo" (
    "id" TEXT NOT NULL,
    "cycleId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "day" INTEGER NOT NULL,
    "grade" TEXT,
    "score" DECIMAL(4,1),
    "fragmentation" INTEGER,
    "kinetics" JSONB,
    "fate" "EmbryoFate" NOT NULL DEFAULT 'CULTURE',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Embryo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Tank" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "model" TEXT,
    "content" TEXT,
    "capacity" INTEGER NOT NULL,
    "status" "TankStatus" NOT NULL DEFAULT 'ACTIVE',

    CONSTRAINT "Tank_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TankReading" (
    "id" TEXT NOT NULL,
    "tankId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tempC" DECIMAL(5,1) NOT NULL,
    "ln2Pct" INTEGER NOT NULL,

    CONSTRAINT "TankReading_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Straw" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "dossierId" TEXT NOT NULL,
    "type" "StrawType" NOT NULL,
    "detail" TEXT,
    "frozenAt" TIMESTAMP(3) NOT NULL,
    "tankId" TEXT NOT NULL,
    "canister" TEXT NOT NULL,
    "cane" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "status" "StrawStatus" NOT NULL DEFAULT 'STOCKEE',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Straw_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Consent" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "dossierId" TEXT NOT NULL,
    "type" "ConsentType" NOT NULL,
    "status" "ConsentStatus" NOT NULL DEFAULT 'A_RECUEILLIR',
    "choice" TEXT,
    "dueAt" TIMESTAMP(3),
    "signedAt" TIMESTAMP(3),
    "signers" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Consent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Appointment" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "dossierId" TEXT,
    "type" "ActType" NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "room" TEXT NOT NULL,
    "staffId" TEXT,
    "status" "ApptStatus" NOT NULL DEFAULT 'PREVU',
    "note" TEXT,

    CONSTRAINT "Appointment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WitnessEvent" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "step" TEXT NOT NULL,
    "detail" TEXT,
    "expected" TEXT[],
    "scanned" TEXT[],
    "ok" BOOLEAN NOT NULL,
    "operatorId" TEXT NOT NULL,
    "witnessId" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WitnessEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" BIGSERIAL NOT NULL,
    "clinicId" TEXT NOT NULL,
    "userId" TEXT,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT,
    "data" JSONB,
    "ip" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Invoice" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "dossierId" TEXT NOT NULL,
    "number" TEXT,
    "currency" "Currency" NOT NULL,
    "status" "InvoiceStatus" NOT NULL DEFAULT 'BROUILLON',
    "issuedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvoiceLine" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "code" TEXT,
    "label" TEXT NOT NULL,
    "qty" INTEGER NOT NULL DEFAULT 1,
    "unitPrice" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "InvoiceLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "provider" TEXT,
    "reference" TEXT,
    "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_clinicId_idx" ON "User"("clinicId");

-- CreateIndex
CREATE INDEX "Patient_clinicId_lastName_idx" ON "Patient"("clinicId", "lastName");

-- CreateIndex
CREATE INDEX "Dossier_clinicId_status_idx" ON "Dossier"("clinicId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Dossier_clinicId_number_key" ON "Dossier"("clinicId", "number");

-- CreateIndex
CREATE INDEX "Cycle_clinicId_stage_idx" ON "Cycle"("clinicId", "stage");

-- CreateIndex
CREATE UNIQUE INDEX "Cycle_dossierId_attempt_key" ON "Cycle"("dossierId", "attempt");

-- CreateIndex
CREATE INDEX "Scan_cycleId_day_idx" ON "Scan"("cycleId", "day");

-- CreateIndex
CREATE INDEX "HcgResult_cycleId_takenAt_idx" ON "HcgResult"("cycleId", "takenAt");

-- CreateIndex
CREATE UNIQUE INDEX "Embryo_cycleId_label_key" ON "Embryo"("cycleId", "label");

-- CreateIndex
CREATE UNIQUE INDEX "Tank_clinicId_code_key" ON "Tank"("clinicId", "code");

-- CreateIndex
CREATE INDEX "TankReading_tankId_at_idx" ON "TankReading"("tankId", "at");

-- CreateIndex
CREATE INDEX "Straw_tankId_canister_cane_idx" ON "Straw"("tankId", "canister", "cane");

-- CreateIndex
CREATE UNIQUE INDEX "Straw_clinicId_code_key" ON "Straw"("clinicId", "code");

-- CreateIndex
CREATE INDEX "Consent_clinicId_status_dueAt_idx" ON "Consent"("clinicId", "status", "dueAt");

-- CreateIndex
CREATE INDEX "Appointment_clinicId_startsAt_idx" ON "Appointment"("clinicId", "startsAt");

-- CreateIndex
CREATE INDEX "WitnessEvent_clinicId_at_idx" ON "WitnessEvent"("clinicId", "at");

-- CreateIndex
CREATE INDEX "AuditLog_clinicId_at_idx" ON "AuditLog"("clinicId", "at");

-- CreateIndex
CREATE INDEX "AuditLog_clinicId_entity_entityId_idx" ON "AuditLog"("clinicId", "entity", "entityId");

-- CreateIndex
CREATE INDEX "Invoice_clinicId_status_idx" ON "Invoice"("clinicId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_clinicId_number_key" ON "Invoice"("clinicId", "number");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Counter" ADD CONSTRAINT "Counter_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Patient" ADD CONSTRAINT "Patient_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dossier" ADD CONSTRAINT "Dossier_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dossier" ADD CONSTRAINT "Dossier_womanId_fkey" FOREIGN KEY ("womanId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dossier" ADD CONSTRAINT "Dossier_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "Patient"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dossier" ADD CONSTRAINT "Dossier_referentId_fkey" FOREIGN KEY ("referentId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cycle" ADD CONSTRAINT "Cycle_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cycle" ADD CONSTRAINT "Cycle_dossierId_fkey" FOREIGN KEY ("dossierId") REFERENCES "Dossier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Scan" ADD CONSTRAINT "Scan_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "Cycle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Scan" ADD CONSTRAINT "Scan_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HcgResult" ADD CONSTRAINT "HcgResult_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "Cycle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Embryo" ADD CONSTRAINT "Embryo_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "Cycle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tank" ADD CONSTRAINT "Tank_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TankReading" ADD CONSTRAINT "TankReading_tankId_fkey" FOREIGN KEY ("tankId") REFERENCES "Tank"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Straw" ADD CONSTRAINT "Straw_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Straw" ADD CONSTRAINT "Straw_dossierId_fkey" FOREIGN KEY ("dossierId") REFERENCES "Dossier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Straw" ADD CONSTRAINT "Straw_tankId_fkey" FOREIGN KEY ("tankId") REFERENCES "Tank"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Consent" ADD CONSTRAINT "Consent_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Consent" ADD CONSTRAINT "Consent_dossierId_fkey" FOREIGN KEY ("dossierId") REFERENCES "Dossier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_dossierId_fkey" FOREIGN KEY ("dossierId") REFERENCES "Dossier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WitnessEvent" ADD CONSTRAINT "WitnessEvent_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WitnessEvent" ADD CONSTRAINT "WitnessEvent_operatorId_fkey" FOREIGN KEY ("operatorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WitnessEvent" ADD CONSTRAINT "WitnessEvent_witnessId_fkey" FOREIGN KEY ("witnessId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_dossierId_fkey" FOREIGN KEY ("dossierId") REFERENCES "Dossier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceLine" ADD CONSTRAINT "InvoiceLine_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ─── Traçabilité inaltérable ───────────────────────────────────────────
-- Le journal d'audit et le journal du témoin électronique sont en ajout seul :
-- toute modification ou suppression est refusée au niveau de la base.
CREATE OR REPLACE FUNCTION artis_forbid_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Table % en ajout seul : % interdit', TG_TABLE_NAME, TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_log_append_only BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION artis_forbid_mutation();
CREATE TRIGGER witness_append_only BEFORE UPDATE OR DELETE ON "WitnessEvent"
  FOR EACH ROW EXECUTE FUNCTION artis_forbid_mutation();

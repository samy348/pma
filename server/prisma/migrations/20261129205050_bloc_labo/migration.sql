-- AlterTable
ALTER TABLE "Cycle" ADD COLUMN     "embryosTransferred" INTEGER,
ADD COLUMN     "fertilized" INTEGER,
ADD COLUMN     "mii" INTEGER,
ADD COLUMN     "opuChecklist" JSONB,
ADD COLUMN     "transferDetails" JSONB;

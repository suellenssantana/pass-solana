ALTER TABLE "Pass" ADD COLUMN "checkInSignature" TEXT;

CREATE UNIQUE INDEX "Pass_checkInSignature_key" ON "Pass"("checkInSignature");

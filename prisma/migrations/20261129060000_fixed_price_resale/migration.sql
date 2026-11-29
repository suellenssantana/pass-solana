CREATE TYPE "ResaleStatus" AS ENUM ('ACTIVE', 'SOLD', 'CANCELLED');

ALTER TYPE "PassStatus" ADD VALUE 'LISTED';

CREATE TABLE "ResaleListing" (
    "id" TEXT NOT NULL,
    "passId" TEXT NOT NULL,
    "assetAddress" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "sellerWallet" TEXT NOT NULL,
    "buyerWallet" TEXT,
    "priceMinor" INTEGER NOT NULL,
    "status" "ResaleStatus" NOT NULL DEFAULT 'ACTIVE',
    "listSignature" TEXT NOT NULL,
    "purchaseSignature" TEXT,
    "cancelSignature" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "soldAt" TIMESTAMP(3),

    CONSTRAINT "ResaleListing_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ResaleListing_passId_key" ON "ResaleListing"("passId");
CREATE UNIQUE INDEX "ResaleListing_assetAddress_key" ON "ResaleListing"("assetAddress");
CREATE UNIQUE INDEX "ResaleListing_listSignature_key" ON "ResaleListing"("listSignature");
CREATE UNIQUE INDEX "ResaleListing_purchaseSignature_key" ON "ResaleListing"("purchaseSignature");
CREATE UNIQUE INDEX "ResaleListing_cancelSignature_key" ON "ResaleListing"("cancelSignature");
CREATE INDEX "ResaleListing_status_createdAt_idx" ON "ResaleListing"("status", "createdAt");
CREATE INDEX "ResaleListing_eventId_status_idx" ON "ResaleListing"("eventId", "status");

ALTER TABLE "ResaleListing"
ADD CONSTRAINT "ResaleListing_passId_fkey"
FOREIGN KEY ("passId") REFERENCES "Pass"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ResaleListing"
ADD CONSTRAINT "ResaleListing_eventId_fkey"
FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

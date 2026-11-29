ALTER TABLE "Organizer" ADD COLUMN "wallet" TEXT;
ALTER TABLE "Event" ADD COLUMN "chainEventId" TEXT;
ALTER TABLE "Pass" ADD COLUMN "chainAsset" TEXT;

CREATE UNIQUE INDEX "Organizer_wallet_key" ON "Organizer"("wallet");
CREATE UNIQUE INDEX "Event_chainEventId_key" ON "Event"("chainEventId");
CREATE UNIQUE INDEX "Pass_chainAsset_key" ON "Pass"("chainAsset");

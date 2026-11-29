import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { readSession } from "@/lib/session";
import { buildOnchainListingCancellation, verifyOnchainListingCancellation } from "@/lib/solana";
import { PASS_PROGRAM_ID } from "@/lib/pass-program";

const confirmSchema = z.object({ signature: z.string().min(80).max(100) });

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const session = readSession(request);
  if (!session) return NextResponse.json({ error: "Sign in with the wallet that owns this pass" }, { status: 401 });
  if (!PASS_PROGRAM_ID) return NextResponse.json({ error: "PASS resale is not configured on this deployment" }, { status: 503 });
  const pass = await prisma.pass.findUnique({
    where: { id },
    include: { event: { include: { organizer: true } }, resaleListings: { where: { status: "ACTIVE" }, take: 1 } },
  });
  const listing = pass?.resaleListings[0];
  if (!pass || pass.ownerWallet !== session.wallet || !listing || listing.sellerWallet !== session.wallet) {
    return NextResponse.json({ error: "Active resale listing not found for this wallet" }, { status: 404 });
  }
  if (pass.status !== "LISTED" || !pass.chainAsset || !pass.event.chainEventId || !pass.event.organizer.wallet) {
    return NextResponse.json({ error: "This pass is not currently listed" }, { status: 409 });
  }
  const { transaction, lastValidBlockHeight } = await buildOnchainListingCancellation({
    sellerAddress: session.wallet,
    assetAddress: pass.chainAsset,
    eventId: pass.event.chainEventId,
    organizerAddress: pass.event.organizer.wallet,
    priceMinor: listing.priceMinor,
  });
  return NextResponse.json({
    transaction: transaction.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64"),
    lastValidBlockHeight,
  });
}

export async function PUT(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const session = readSession(request);
  if (!session) return NextResponse.json({ error: "Sign in with the wallet that owns this pass" }, { status: 401 });
  const parsed = confirmSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid listing cancellation confirmation" }, { status: 400 });
  const pass = await prisma.pass.findUnique({
    where: { id },
    include: { event: { include: { organizer: true } }, resaleListings: { where: { status: "ACTIVE" }, take: 1 } },
  });
  const listing = pass?.resaleListings[0];
  if (!pass || pass.ownerWallet !== session.wallet || !listing || listing.sellerWallet !== session.wallet
    || !pass.chainAsset || !pass.event.chainEventId || !pass.event.organizer.wallet) {
    return NextResponse.json({ error: "Active resale listing not found for this wallet" }, { status: 404 });
  }
  if (listing.cancelSignature === parsed.data.signature && listing.status === "CANCELLED") {
    return NextResponse.json({ success: true, alreadyConfirmed: true });
  }
  const verified = await verifyOnchainListingCancellation({
    signature: parsed.data.signature,
    sellerAddress: session.wallet,
    assetAddress: pass.chainAsset,
    eventId: pass.event.chainEventId,
    organizerAddress: pass.event.organizer.wallet,
  });
  if (!verified) return NextResponse.json({ error: "Cancellation transaction could not be verified on Solana Devnet" }, { status: 402 });
  const updated = await prisma.$transaction(async tx => {
    const listingUpdate = await tx.resaleListing.updateMany({
      where: { id: listing.id, status: "ACTIVE", sellerWallet: session.wallet },
      data: { status: "CANCELLED", cancelSignature: parsed.data.signature },
    });
    const passUpdate = await tx.pass.updateMany({
      where: { id: pass.id, status: "LISTED", ownerWallet: session.wallet },
      data: { status: "ACTIVE" },
    });
    if (!listingUpdate.count || !passUpdate.count) throw new Error("PASS_STATE_CHANGED");
    await tx.auditLog.create({
      data: { actor: session.wallet, action: "PASS_RESALE_CANCELLED", entityType: "Pass", entityId: pass.id, metadata: { signature: parsed.data.signature } },
    });
    return true;
  }).catch(error => {
    if (error instanceof Error && error.message === "PASS_STATE_CHANGED") return false;
    throw error;
  });
  if (!updated) return NextResponse.json({ error: "Pass state changed. Reload your wallet before trying again." }, { status: 409 });
  return NextResponse.json({ success: true });
}

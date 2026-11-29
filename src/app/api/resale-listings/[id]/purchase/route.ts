import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { readSession } from "@/lib/session";
import { buildOnchainResalePurchase, verifyOnchainResalePurchase } from "@/lib/solana";
import { PASS_PROGRAM_ID } from "@/lib/pass-program";

const confirmSchema = z.object({ signature: z.string().min(80).max(100) });

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const session = readSession(request);
  if (!session) return NextResponse.json({ error: "Sign in with your wallet to buy a listed pass" }, { status: 401 });
  if (!PASS_PROGRAM_ID) return NextResponse.json({ error: "PASS resale is not configured on this deployment" }, { status: 503 });
  const listing = await prisma.resaleListing.findUnique({
    where: { id },
    include: { pass: { include: { event: { include: { organizer: true } } } } },
  });
  if (!listing || listing.status !== "ACTIVE" || listing.pass.status !== "LISTED"
    || !listing.pass.event.chainEventId || !listing.pass.event.organizer.wallet || listing.pass.event.officialUrl) {
    return NextResponse.json({ error: "This resale listing is no longer available" }, { status: 404 });
  }
  if (listing.sellerWallet === session.wallet) return NextResponse.json({ error: "You cannot buy your own ticket listing" }, { status: 409 });
  if (!listing.pass.chainAsset || listing.assetAddress !== listing.pass.chainAsset) {
    return NextResponse.json({ error: "Listing is not linked to a valid on-chain pass" }, { status: 409 });
  }
  const { transaction, lastValidBlockHeight, listingAddress } = await buildOnchainResalePurchase({
    buyerAddress: session.wallet,
    sellerAddress: listing.sellerWallet,
    assetAddress: listing.assetAddress,
    eventId: listing.pass.event.chainEventId,
    organizerAddress: listing.pass.event.organizer.wallet,
    priceMinor: listing.priceMinor,
  });
  return NextResponse.json({
    transaction: transaction.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64"),
    lastValidBlockHeight,
    listingAddress,
  });
}

export async function PUT(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const session = readSession(request);
  if (!session) return NextResponse.json({ error: "Sign in with your wallet to confirm this purchase" }, { status: 401 });
  const parsed = confirmSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid resale purchase confirmation" }, { status: 400 });
  const listing = await prisma.resaleListing.findUnique({
    where: { id },
    include: { pass: { include: { event: { include: { organizer: true } } } } },
  });
  if (!listing || !listing.pass.chainAsset || !listing.pass.event.chainEventId || !listing.pass.event.organizer.wallet) {
    return NextResponse.json({ error: "Resale listing not found" }, { status: 404 });
  }
  const existing = await prisma.resaleListing.findUnique({ where: { purchaseSignature: parsed.data.signature } });
  if (existing?.id === listing.id && existing.buyerWallet === session.wallet) {
    return NextResponse.json({ success: true, passId: listing.passId, alreadyConfirmed: true });
  }
  if (listing.status !== "ACTIVE" || listing.pass.status !== "LISTED" || listing.sellerWallet === session.wallet) {
    return NextResponse.json({ error: "This resale listing is no longer available" }, { status: 409 });
  }
  const verified = await verifyOnchainResalePurchase({
    signature: parsed.data.signature,
    buyerAddress: session.wallet,
    sellerAddress: listing.sellerWallet,
    assetAddress: listing.assetAddress,
    eventId: listing.pass.event.chainEventId,
    organizerAddress: listing.pass.event.organizer.wallet,
  });
  if (!verified) return NextResponse.json({ error: "Purchase transaction could not be verified on Solana Devnet" }, { status: 402 });
  const updated = await prisma.$transaction(async tx => {
    const listingUpdate = await tx.resaleListing.updateMany({
      where: { id: listing.id, status: "ACTIVE" },
      data: { status: "SOLD", buyerWallet: session.wallet, purchaseSignature: parsed.data.signature, soldAt: new Date() },
    });
    const passUpdate = await tx.pass.updateMany({
      where: { id: listing.passId, status: "LISTED", ownerWallet: listing.sellerWallet },
      data: { status: "ACTIVE", ownerWallet: session.wallet, userId: session.userId, qrNonceHash: null, qrExpiresAt: null },
    });
    if (!listingUpdate.count || !passUpdate.count) throw new Error("PASS_STATE_CHANGED");
    await tx.auditLog.create({
      data: { actor: session.wallet, action: "PASS_RESALE_PURCHASED", entityType: "Pass", entityId: listing.passId, metadata: { signature: parsed.data.signature, seller: listing.sellerWallet, priceMinor: listing.priceMinor } },
    });
    return true;
  }).catch(error => {
    if (error instanceof Error && error.message === "PASS_STATE_CHANGED") return false;
    throw error;
  });
  if (!updated) return NextResponse.json({ error: "Pass state changed. Contact support with your transaction signature." }, { status: 409 });
  return NextResponse.json({ success: true, passId: listing.passId });
}

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { readSession } from "@/lib/session";
import { buildOnchainTicketListing, verifyOnchainTicketListing } from "@/lib/solana";
import { PASS_PROGRAM_ID } from "@/lib/pass-program";

const prepareSchema = z.object({ priceMinor: z.number().int().positive().max(2_147_483_647) });
const confirmSchema = z.object({ priceMinor: z.number().int().positive().max(2_147_483_647), signature: z.string().min(80).max(100) });

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const session = readSession(request);
  if (!session) return NextResponse.json({ error: "Sign in with the wallet that owns this pass" }, { status: 401 });
  if (!PASS_PROGRAM_ID) return NextResponse.json({ error: "PASS resale is not configured on this deployment" }, { status: 503 });
  const parsed = prepareSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter a valid USDC listing price" }, { status: 400 });
  const pass = await prisma.pass.findUnique({
    where: { id },
    include: { event: { include: { organizer: true } }, resaleListings: { where: { status: "ACTIVE" }, take: 1 } },
  });
  if (!pass || pass.ownerWallet !== session.wallet) return NextResponse.json({ error: "Pass not found for this wallet" }, { status: 404 });
  if (pass.status !== "ACTIVE" || pass.resaleListings.length) return NextResponse.json({ error: "Only an active, unlisted pass can be listed" }, { status: 409 });
  if (!pass.chainAsset || !pass.event.chainEventId || !pass.event.organizer.wallet || pass.event.officialUrl) {
    return NextResponse.json({ error: "Only a PASS ticket minted for an on-chain event can be resold" }, { status: 409 });
  }
  const { transaction, lastValidBlockHeight, listingAddress } = await buildOnchainTicketListing({
    sellerAddress: session.wallet,
    assetAddress: pass.chainAsset,
    eventId: pass.event.chainEventId,
    organizerAddress: pass.event.organizer.wallet,
    priceMinor: parsed.data.priceMinor,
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
  if (!session) return NextResponse.json({ error: "Sign in with the wallet that owns this pass" }, { status: 401 });
  const parsed = confirmSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid resale listing confirmation" }, { status: 400 });
  const pass = await prisma.pass.findUnique({
    where: { id },
    include: { event: { include: { organizer: true } } },
  });
  if (!pass || pass.ownerWallet !== session.wallet) return NextResponse.json({ error: "Pass not found for this wallet" }, { status: 404 });
  if (!pass.chainAsset || !pass.event.chainEventId || !pass.event.organizer.wallet) {
    return NextResponse.json({ error: "This pass is not linked to an on-chain event" }, { status: 409 });
  }
  const existing = await prisma.resaleListing.findUnique({ where: { listSignature: parsed.data.signature } });
  if (existing?.passId === pass.id && existing.sellerWallet === session.wallet) {
    return NextResponse.json({ success: true, listingId: existing.id, alreadyConfirmed: true });
  }
  const verified = await verifyOnchainTicketListing({
    signature: parsed.data.signature,
    sellerAddress: session.wallet,
    assetAddress: pass.chainAsset,
    eventId: pass.event.chainEventId,
    organizerAddress: pass.event.organizer.wallet,
    priceMinor: parsed.data.priceMinor,
  });
  if (!verified) return NextResponse.json({ error: "Listing transaction could not be verified on Solana Devnet" }, { status: 402 });

  const listing = await prisma.$transaction(async tx => {
    const updated = await tx.pass.updateMany({
      where: { id: pass.id, status: "ACTIVE", ownerWallet: session.wallet },
      data: { status: "LISTED", qrNonceHash: null, qrExpiresAt: null },
    });
    if (updated.count !== 1) throw new Error("PASS_STATE_CHANGED");
    const saved = await tx.resaleListing.upsert({
      where: { passId: pass.id },
      create: {
        passId: pass.id,
        assetAddress: pass.chainAsset!,
        eventId: pass.eventId,
        sellerWallet: session.wallet,
        priceMinor: parsed.data.priceMinor,
        listSignature: parsed.data.signature,
      },
      update: {
        assetAddress: pass.chainAsset!,
        eventId: pass.eventId,
        sellerWallet: session.wallet,
        buyerWallet: null,
        priceMinor: parsed.data.priceMinor,
        status: "ACTIVE",
        listSignature: parsed.data.signature,
        purchaseSignature: null,
        cancelSignature: null,
        soldAt: null,
      },
    });
    await tx.auditLog.create({
      data: { actor: session.wallet, action: "PASS_LISTED_FOR_RESALE", entityType: "Pass", entityId: pass.id, metadata: { signature: parsed.data.signature, priceMinor: parsed.data.priceMinor } },
    });
    return saved;
  }).catch(error => {
    if (error instanceof Error && error.message === "PASS_STATE_CHANGED") return null;
    throw error;
  });
  if (!listing) return NextResponse.json({ error: "Pass state changed. Reload your wallet before trying again." }, { status: 409 });
  return NextResponse.json({ success: true, listingId: listing.id });
}

import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { PublicKey } from "@solana/web3.js";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { readSession } from "@/lib/session";
import { decodeEventConfig, eventPda, DEVNET_USDC_MINT, PASS_PROGRAM_ID } from "@/lib/pass-program";
import { connection } from "@/lib/solana";
import { getCuratedEventListings } from "@/lib/curated-events";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]{4,80}$/),
  chainEventId: z.string().regex(/^[0-9a-f]{64}$/i),
  title: z.string().trim().min(3).max(96),
  description: z.string().trim().min(10).max(2000),
  category: z.string().trim().min(2).max(40),
  city: z.string().trim().min(2).max(80),
  country: z.string().trim().min(2).max(80),
  venue: z.string().trim().max(120).optional(),
  startsAt: z.iso.datetime(),
  imageUrl: z.url().refine(value => value.startsWith("https://")),
  capacity: z.number().int().min(1).max(100_000),
  priceMinor: z.number().int().min(1).max(100_000_000),
});

export async function GET() {
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ events: getCuratedEventListings(), catalogMode: "curated" });
  }
  const events = await prisma.event.findMany({ where: { status: "PUBLISHED", startsAt: { gte: new Date(Date.now() - 86400000) } }, orderBy: { startsAt: "asc" }, select: { id: true, slug: true, title: true, description: true, category: true, city: true, country: true, venue: true, startsAt: true, dateLabel: true, imageUrl: true, officialUrl: true, currency: true, priceMinor: true, capacity: true, sold: true, chainEventId: true, organizer: { select: { wallet: true } } } });
  return NextResponse.json({ events, catalogMode: "database" });
}

export async function POST(request: NextRequest) {
  const session = readSession(request);
  if (!session) return NextResponse.json({ error: "Sign in with your wallet to publish an event" }, { status: 401 });
  if (!PASS_PROGRAM_ID) return NextResponse.json({ error: "PASS Anchor program is not configured" }, { status: 503 });

  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid event details", details: parsed.error.flatten() }, { status: 400 });
  const input = parsed.data;
  const treasuryAddress = process.env.SOLANA_TREASURY_ADDRESS;
  if (!treasuryAddress) return NextResponse.json({ error: "Devnet treasury is not configured" }, { status: 503 });
  let treasury: PublicKey;
  try {
    treasury = new PublicKey(treasuryAddress);
  } catch {
    return NextResponse.json({ error: "Devnet treasury configuration is invalid" }, { status: 503 });
  }

  const eventAddress = eventPda(new PublicKey(session.wallet), Buffer.from(input.chainEventId, "hex"));
  const account = await connection.getAccountInfo(eventAddress, "finalized");
  if (!account || !account.owner.equals(PASS_PROGRAM_ID)) {
    return NextResponse.json({ error: "Event configuration was not found on Solana Devnet" }, { status: 409 });
  }

  let chainEvent;
  try {
    chainEvent = decodeEventConfig(account.data);
  } catch {
    return NextResponse.json({ error: "Could not read the on-chain event configuration" }, { status: 409 });
  }

  const appUrl = process.env.APP_URL;
  if (!appUrl) return NextResponse.json({ error: "APP_URL is not configured" }, { status: 503 });
  const metadataUri = new URL(`/api/events/${input.slug}/metadata`, appUrl).toString();
  if (!metadataUri.startsWith("https://") && process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "APP_URL must use HTTPS in production" }, { status: 503 });
  }
  const expectedPrice = BigInt(input.priceMinor) * 10_000n;
  if (!chainEvent.organizer.equals(new PublicKey(session.wallet))
    || chainEvent.eventId !== input.chainEventId
    || !chainEvent.treasury.equals(treasury)
    || !chainEvent.usdcMint.equals(DEVNET_USDC_MINT)
    || chainEvent.capacity !== input.capacity
    || chainEvent.priceUsdc !== expectedPrice
    || chainEvent.title !== input.title
    || chainEvent.metadataUri !== metadataUri) {
    return NextResponse.json({ error: "On-chain event data does not match the submitted event" }, { status: 409 });
  }

  const wallet = session.wallet;
  const slug = input.slug;
  const event = await prisma.$transaction(async tx => {
    const organizer = await tx.organizer.upsert({
      where: { wallet },
      update: {},
      create: {
        wallet,
        name: `Organizer ${wallet.slice(0, 6)}`,
        slug: `wallet-${createHash("sha256").update(wallet).digest("hex").slice(0, 16)}`,
        email: `${wallet}@wallet.pass.invalid`,
      },
    });
    return tx.event.upsert({
      where: { chainEventId: input.chainEventId },
      update: {},
      create: {
        ...input,
        chainEventId: input.chainEventId,
        slug,
        startsAt: new Date(input.startsAt),
        currency: "USD",
        organizerId: organizer.id,
      },
      select: { id: true, slug: true, title: true },
    });
  });
  return NextResponse.json({ event }, { status: 201 });
}

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { PublicKey } from "@solana/web3.js";
import { prisma } from "@/lib/prisma";
const schema = z.object({ eventId: z.string().min(1), quantity: z.number().int().min(1).max(4), paymentRail: z.enum(["SOLANA_USDC", "STRIPE"]), buyerWallet: z.string().optional(), buyerEmail: z.email().optional() });
export async function POST(request: NextRequest) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid order details", details: parsed.error.flatten() }, { status: 400 });
  const input = parsed.data;
  if (input.paymentRail === "SOLANA_USDC") {
    if (!input.buyerWallet) return NextResponse.json({ error: "Connect a Solana wallet first" }, { status: 400 });
    try {
      new PublicKey(input.buyerWallet);
    } catch {
      return NextResponse.json({ error: "Invalid Solana wallet address" }, { status: 400 });
    }
  }
  const event = await prisma.event.findFirst({ where: { id: input.eventId, status: "PUBLISHED" } });
  if (!event) return NextResponse.json({ error: "Event not found" }, { status: 404 });
  if (event.officialUrl) return NextResponse.json({ error: "This event is listed for discovery only. Use its official event page for tickets." }, { status: 409 });
  if (input.paymentRail === "SOLANA_USDC" && !input.buyerWallet) return NextResponse.json({ error: "Connect a Solana wallet first" }, { status: 400 });
  if (input.paymentRail === "SOLANA_USDC" && (!event.chainEventId || input.quantity !== 1)) return NextResponse.json({ error: "On-chain checkout requires a published PASS event and one ticket per transaction" }, { status: 409 });
  if (input.paymentRail === "STRIPE" && !input.buyerEmail) return NextResponse.json({ error: "Email is required for card checkout" }, { status: 400 });
  const totalMinor = event.priceMinor * input.quantity;
  if (totalMinor <= 0) return NextResponse.json({ error: "Free ticket checkout is not enabled in this release" }, { status: 400 });
  try {
    const order = await prisma.$transaction(async tx => {
      const reserved = await tx.event.updateMany({ where: { id: event.id, status: "PUBLISHED", reserved: { lte: event.capacity - event.sold - input.quantity } }, data: { reserved: { increment: input.quantity } } });
      if (reserved.count !== 1) throw new Error("SOLD_OUT");
      return tx.order.create({ data: { eventId: event.id, quantity: input.quantity, unitPriceMinor: event.priceMinor, totalMinor, currency: event.currency, paymentRail: input.paymentRail, buyerWallet: input.buyerWallet, buyerEmail: input.buyerEmail, expiresAt: new Date(Date.now() + 15 * 60 * 1000) }, select: { id: true, reference: true, totalMinor: true, currency: true, expiresAt: true, paymentRail: true } });
    }, { isolationLevel: "Serializable" });
    return NextResponse.json({ order }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "SOLD_OUT") return NextResponse.json({ error: "Not enough tickets available" }, { status: 409 });
    throw error;
  }
}

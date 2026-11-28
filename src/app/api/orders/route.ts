import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { readSession } from "@/lib/session";
const schema = z.object({ eventId: z.string().min(1), quantity: z.number().int().min(1).max(4), paymentRail: z.enum(["SOLANA_USDC", "STRIPE"]), buyerWallet: z.string().optional(), buyerEmail: z.email().optional() });
export async function POST(request: NextRequest) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid order details", details: parsed.error.flatten() }, { status: 400 });
  const input = parsed.data;
  const session = readSession(request);
  if (input.paymentRail === "SOLANA_USDC" && !session) return NextResponse.json({ error: "Sign in with your Solana wallet before checkout" }, { status: 401 });
  const event = await prisma.event.findFirst({ where: { id: input.eventId, status: "PUBLISHED", startsAt: { gt: new Date() } } });
  if (!event) return NextResponse.json({ error: "Event not found" }, { status: 404 });
  if (input.paymentRail === "SOLANA_USDC" && !session?.wallet) return NextResponse.json({ error: "Connect a Solana wallet first" }, { status: 400 });
  if (input.paymentRail === "STRIPE" && !session?.email) return NextResponse.json({ error: "Sign in with your email before card checkout" }, { status: 401 });
  const totalMinor = event.priceMinor * input.quantity;
  if (totalMinor <= 0) return NextResponse.json({ error: "Free ticket checkout is not enabled in this release" }, { status: 400 });
  try {
    const order = await prisma.$transaction(async tx => {
      const reserved = await tx.event.updateMany({ where: { id: event.id, status: "PUBLISHED", sold: event.sold, reserved: { lte: event.capacity - event.sold - input.quantity } }, data: { reserved: { increment: input.quantity } } });
      if (reserved.count !== 1) throw new Error("SOLD_OUT");
      return tx.order.create({ data: { eventId: event.id, quantity: input.quantity, unitPriceMinor: event.priceMinor, totalMinor, currency: event.currency, paymentRail: input.paymentRail, buyerWallet: session?.wallet, userId: session?.userId, buyerEmail: session?.email, expiresAt: new Date(Date.now() + 60 * 60 * 1000) }, select: { id: true, reference: true, totalMinor: true, currency: true, expiresAt: true, paymentRail: true } });
    }, { isolationLevel: "Serializable" });
    return NextResponse.json({ order }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "SOLD_OUT") return NextResponse.json({ error: "Not enough tickets available" }, { status: 409 });
    throw error;
  }
}

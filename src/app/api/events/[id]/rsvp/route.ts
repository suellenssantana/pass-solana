import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readSession } from "@/lib/session";
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params, session = readSession(request);
  if (!session) return NextResponse.json({ error: "Sign in before claiming a free pass" }, { status: 401 });
  const event = await prisma.event.findFirst({ where: { id, status: "PUBLISHED", priceMinor: 0, startsAt: { gt: new Date() } } });
  if (!event) return NextResponse.json({ error: "Free RSVP is not available for this event" }, { status: 404 });
  try {
    const order = await prisma.$transaction(async tx => {
      const reserved = await tx.event.updateMany({ where: { id, status: "PUBLISHED", priceMinor: 0, sold: event.sold, reserved: { lte: event.capacity - event.sold - 1 } }, data: { reserved: { increment: 1 } } });
      if (!reserved.count) throw new Error("SOLD_OUT");
      const created = await tx.order.create({ data: { eventId: id, quantity: 1, unitPriceMinor: 0, totalMinor: 0, currency: "USD", paymentRail: "FREE", status: "PAID", userId: session.userId, buyerWallet: session.wallet, paidAt: new Date(), expiresAt: new Date(Date.now()+60_000) } });
      await tx.event.update({ where: { id }, data: { reserved: { decrement: 1 }, sold: { increment: 1 } } });
      await tx.payment.create({ data: { orderId: created.id, rail: "FREE", amountMinor: 0, currency: "USD", verifiedAt: new Date(), rawStatus: "free-rsvp" } });
      await tx.pass.create({ data: { orderId: created.id, eventId: id, userId: session.userId, ownerWallet: session.wallet } });
      await tx.auditLog.create({ data: { actor: session.wallet || session.email || session.userId, action: "FREE_PASS_CLAIMED", entityType: "Event", entityId: id } });
      return created;
    }, { isolationLevel: "Serializable" });
    return NextResponse.json({ success: true, orderId: order.id, passesUrl: "/my-passes" }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "SOLD_OUT") return NextResponse.json({ error: "This event is sold out" }, { status: 409 });
    throw error;
  }
}

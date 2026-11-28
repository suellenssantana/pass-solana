import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { stripe } from "@/lib/stripe";
import { prisma } from "@/lib/prisma";
export async function POST(request: Request) {
  if (!stripe || !process.env.STRIPE_WEBHOOK_SECRET) return NextResponse.json({ error: "Stripe webhook is not configured" }, { status: 503 });
  const body = await request.text(), signature = (await headers()).get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  let event;
  try { event = stripe.webhooks.constructEvent(body, signature, process.env.STRIPE_WEBHOOK_SECRET); }
  catch { return NextResponse.json({ error: "Invalid webhook signature" }, { status: 400 }); }
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    const session = event.data.object;
    if (session.payment_status !== "paid") return NextResponse.json({ received: true });
    const orderId = session.metadata?.orderId;
    if (orderId) {
      await prisma.$transaction(async tx => {
        const order = await tx.order.findUnique({ where: { id: orderId } });
        if (!order || order.paymentRail !== "STRIPE" || order.status === "PAID") return;
        const changed = await tx.order.updateMany({ where: { id: orderId, status: "PENDING" }, data: { status: "PAID", paidAt: new Date(), stripeSessionId: session.id } });
        if (!changed.count) return;
        await tx.event.update({ where: { id: order.eventId }, data: { reserved: { decrement: order.quantity }, sold: { increment: order.quantity } } });
        await tx.payment.create({ data: { orderId, rail: "STRIPE", amountMinor: order.totalMinor, currency: order.currency, providerReference: session.id, verifiedAt: new Date(), rawStatus: "paid" } });
        for (let i = 0; i < order.quantity; i++) await tx.pass.create({ data: { orderId, eventId: order.eventId, userId: order.userId } });
        await tx.auditLog.create({ data: { actor: "stripe-webhook", action: "ORDER_PAID", entityType: "Order", entityId: orderId } });
      }, { isolationLevel: "Serializable" });
    }
  }
  return NextResponse.json({ received: true });
}

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
import { readSession } from "@/lib/session";
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const session = readSession(request);
  if (!session?.email) return NextResponse.json({ error: "Email session required" }, { status: 401 });
  if (!stripe) return NextResponse.json({ error: "Card payments are not configured on this deployment" }, { status: 503 });
  const order = await prisma.order.findUnique({ where: { id }, include: { event: true } });
  if (!order || order.status !== "PENDING" || order.paymentRail !== "STRIPE" || order.expiresAt < new Date() || order.userId !== session.userId || order.buyerEmail !== session.email) return NextResponse.json({ error: "Order unavailable or expired" }, { status: 409 });
  if (order.stripeSessionId) { const existing = await stripe.checkout.sessions.retrieve(order.stripeSessionId); if (existing.status === "open" && existing.url) return NextResponse.json({ url: existing.url }); }
  const checkoutSession = await stripe.checkout.sessions.create({ mode: "payment", expires_at: Math.floor(order.expiresAt.getTime() / 1000), customer_email: order.buyerEmail || undefined, line_items: [{ quantity: order.quantity, price_data: { currency: "usd", unit_amount: order.unitPriceMinor, product_data: { name: order.event.title, description: `Pass ticket · ${order.event.city}` } } }], metadata: { orderId: order.id }, success_url: `${process.env.APP_URL}/checkout/success?session_id={CHECKOUT_SESSION_ID}`, cancel_url: `${process.env.APP_URL}/?checkout=cancelled#explore` });
  await prisma.order.update({ where: { id }, data: { stripeSessionId: checkoutSession.id } });
  return NextResponse.json({ url: checkoutSession.url });
}

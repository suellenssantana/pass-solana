import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!stripe) return NextResponse.json({ error: "Card payments are not configured on this deployment" }, { status: 503 });
  const order = await prisma.order.findUnique({ where: { id }, include: { event: true } });
  if (!order || order.status !== "PENDING" || order.paymentRail !== "STRIPE" || order.expiresAt < new Date()) return NextResponse.json({ error: "Order unavailable or expired" }, { status: 409 });
  const session = await stripe.checkout.sessions.create({ mode: "payment", expires_at: Math.floor(order.expiresAt.getTime() / 1000), customer_email: order.buyerEmail || undefined, line_items: [{ quantity: order.quantity, price_data: { currency: "usd", unit_amount: order.unitPriceMinor, product_data: { name: order.event.title, description: `Pass ticket · ${order.event.city}` } } }], metadata: { orderId: order.id }, success_url: `${process.env.APP_URL}/checkout/success?session_id={CHECKOUT_SESSION_ID}`, cancel_url: `${process.env.APP_URL}/?checkout=cancelled#explore` });
  await prisma.order.update({ where: { id }, data: { stripeSessionId: session.id } });
  return NextResponse.json({ url: session.url });
}

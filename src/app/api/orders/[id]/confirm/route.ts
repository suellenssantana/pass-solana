import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifyUsdcPayment } from "@/lib/solana";
import { readSession } from "@/lib/session";
const schema = z.object({ signature: z.string().min(40), wallet: z.string().min(32).max(64) });
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const session = readSession(request);
  if (!session) return NextResponse.json({ error: "Wallet session required" }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid payment confirmation" }, { status: 400 });
  const order = await prisma.order.findUnique({ where: { id } });
  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  if (order.status === "PAID") return NextResponse.json({ success: true, alreadyPaid: true });
  if (order.status !== "PENDING" || order.paymentRail !== "SOLANA_USDC" || order.expiresAt < new Date()) return NextResponse.json({ error: "Order is no longer payable" }, { status: 409 });
  if (!session.wallet || session.wallet !== parsed.data.wallet || (order.buyerWallet && order.buyerWallet !== session.wallet)) return NextResponse.json({ error: "Wallet mismatch" }, { status: 403 });
  const treasury = process.env.SOLANA_TREASURY_ADDRESS, mint = process.env.SOLANA_USDC_MINT;
  if (!treasury || !mint) return NextResponse.json({ error: "Solana checkout is not configured" }, { status: 503 });
  const verified = await verifyUsdcPayment(parsed.data.signature, parsed.data.wallet, treasury, mint, order.totalMinor * 10_000, order.reference);
  if (!verified) return NextResponse.json({ error: "Payment could not be verified on Solana Devnet" }, { status: 402 });
  try {
    await prisma.$transaction(async tx => {
      const updated = await tx.order.updateMany({ where: { id, status: "PENDING" }, data: { status: "PAID", paidAt: new Date(), buyerWallet: parsed.data.wallet, paymentSignature: parsed.data.signature } });
      if (updated.count === 0) return;
      await tx.event.update({ where: { id: order.eventId }, data: { reserved: { decrement: order.quantity }, sold: { increment: order.quantity } } });
      await tx.payment.create({ data: { orderId: id, rail: "SOLANA_USDC", amountMinor: order.totalMinor, currency: "USD", providerReference: parsed.data.signature, verifiedAt: new Date(), rawStatus: "confirmed" } });
      for (let i = 0; i < order.quantity; i++) await tx.pass.create({ data: { orderId: id, eventId: order.eventId, ownerWallet: parsed.data.wallet, userId: order.userId } });
      await tx.auditLog.create({ data: { actor: parsed.data.wallet, action: "ORDER_PAID", entityType: "Order", entityId: id, metadata: { signature: parsed.data.signature } } });
    }, { isolationLevel: "Serializable" });
    return NextResponse.json({ success: true, passesUrl: "/my-passes" });
  } catch { return NextResponse.json({ error: "Payment was verified, but pass issuance needs reconciliation. Contact support with your transaction signature.", signature: parsed.data.signature }, { status: 500 }); }
}

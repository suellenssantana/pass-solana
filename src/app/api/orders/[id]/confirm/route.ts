import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifyOnchainTicketPurchase } from "@/lib/solana";
const schema = z.object({ signature: z.string().min(40), wallet: z.string().min(32).max(64), asset: z.string().min(32).max(44) });
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid payment confirmation" }, { status: 400 });
  const order = await prisma.order.findUnique({ where: { id }, include: { event: { include: { organizer: true } } } });
  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  if (order.status === "PAID") {
    const existingPass = await prisma.pass.findFirst({
      where: { orderId: id, chainAsset: parsed.data.asset, chainSignature: parsed.data.signature },
      select: { id: true },
    });
    return existingPass
      ? NextResponse.json({ success: true, alreadyPaid: true })
      : NextResponse.json({ error: "Order has already been fulfilled by a different transaction" }, { status: 409 });
  }
  if (order.status !== "PENDING" || order.paymentRail !== "SOLANA_USDC") return NextResponse.json({ error: "Order is no longer payable" }, { status: 409 });
  if (order.buyerWallet && order.buyerWallet !== parsed.data.wallet) return NextResponse.json({ error: "Wallet mismatch" }, { status: 403 });
  if (order.quantity !== 1 || !order.event.chainEventId || !order.event.organizer.wallet) return NextResponse.json({ error: "This order is not linked to an on-chain event" }, { status: 409 });
  const verified = await verifyOnchainTicketPurchase({
    signature: parsed.data.signature,
    buyerAddress: parsed.data.wallet,
    assetAddress: parsed.data.asset,
    organizerAddress: order.event.organizer.wallet,
    eventId: order.event.chainEventId,
    expectedPriceUsdc: BigInt(order.unitPriceMinor) * 10_000n,
  });
  if (!verified) return NextResponse.json({ error: "Payment could not be verified on Solana Devnet" }, { status: 402 });
  try {
    await prisma.$transaction(async tx => {
      const updated = await tx.order.updateMany({ where: { id, status: "PENDING" }, data: { status: "PAID", paidAt: new Date(), buyerWallet: parsed.data.wallet, paymentSignature: parsed.data.signature } });
      if (updated.count === 0) throw new Error("ORDER_ALREADY_FULFILLED");
      await tx.event.update({ where: { id: order.eventId }, data: { reserved: { decrement: order.quantity }, sold: { increment: order.quantity } } });
      await tx.payment.create({ data: { orderId: id, rail: "SOLANA_USDC", amountMinor: order.totalMinor, currency: "USD", providerReference: parsed.data.signature, verifiedAt: new Date(), rawStatus: "finalized" } });
      await tx.pass.create({ data: { orderId: id, eventId: order.eventId, ownerWallet: parsed.data.wallet, chainSignature: parsed.data.signature, chainAsset: parsed.data.asset } });
      await tx.auditLog.create({ data: { actor: parsed.data.wallet, action: "ONCHAIN_PASS_ISSUED", entityType: "Order", entityId: id, metadata: { signature: parsed.data.signature, asset: parsed.data.asset } } });
    }, { isolationLevel: "Serializable" });
    return NextResponse.json({ success: true, passesUrl: "/my-passes" });
  } catch (error) {
    if (error instanceof Error && error.message === "ORDER_ALREADY_FULFILLED") {
      const existingPass = await prisma.pass.findFirst({
        where: { orderId: id, chainAsset: parsed.data.asset, chainSignature: parsed.data.signature },
        select: { id: true },
      });
      return existingPass
        ? NextResponse.json({ success: true, alreadyPaid: true })
        : NextResponse.json({ error: "Order has already been fulfilled by a different transaction" }, { status: 409 });
    }
    return NextResponse.json({ error: "Payment was verified, but pass issuance needs reconciliation. Contact support with your transaction signature.", signature: parsed.data.signature }, { status: 500 });
  }
}

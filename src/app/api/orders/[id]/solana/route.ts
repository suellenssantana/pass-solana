import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { PublicKey } from "@solana/web3.js";
import { prisma } from "@/lib/prisma";
import { buildOnchainTicketPurchase } from "@/lib/solana";
import { PASS_PROGRAM_ID } from "@/lib/pass-program";
const schema = z.object({ wallet: z.string().min(32).max(64), asset: z.string().min(32).max(44) });
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid wallet address" }, { status: 400 });
  try {
    new PublicKey(parsed.data.wallet);
    new PublicKey(parsed.data.asset);
  } catch {
    return NextResponse.json({ error: "Invalid wallet or asset public key" }, { status: 400 });
  }
  const order = await prisma.order.findUnique({ where: { id }, include: { event: { include: { organizer: true } } } });
  if (!order || order.status !== "PENDING" || order.paymentRail !== "SOLANA_USDC" || order.expiresAt < new Date()) return NextResponse.json({ error: "Order is unavailable or expired" }, { status: 409 });
  if (order.buyerWallet && order.buyerWallet !== parsed.data.wallet) return NextResponse.json({ error: "This order belongs to a different wallet" }, { status: 403 });
  if (!PASS_PROGRAM_ID) return NextResponse.json({ error: "PASS Devnet checkout is not configured on this deployment" }, { status: 503 });
  if (!order.event.chainEventId || !order.event.organizer.wallet) return NextResponse.json({ error: "This event has not been published on-chain" }, { status: 409 });
  try {
    const { transaction, lastValidBlockHeight, eventAddress } = await buildOnchainTicketPurchase({
      buyerAddress: parsed.data.wallet,
      assetAddress: parsed.data.asset,
      eventId: order.event.chainEventId,
      organizerAddress: order.event.organizer.wallet,
      expectedPriceUsdc: BigInt(order.unitPriceMinor) * 10_000n,
    });
    return NextResponse.json({ transaction: transaction.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64"), lastValidBlockHeight, eventAddress });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not prepare the Solana purchase" }, { status: 400 });
  }
}

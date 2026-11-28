import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { buildUsdcTransfer } from "@/lib/solana";
import { readSession } from "@/lib/session";
const schema = z.object({ wallet: z.string().min(32).max(64) });
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const session = readSession(request);
  if (!session) return NextResponse.json({ error: "Wallet session required" }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid wallet address" }, { status: 400 });
  const order = await prisma.order.findUnique({ where: { id } });
  if (!order || order.status !== "PENDING" || order.paymentRail !== "SOLANA_USDC" || order.expiresAt < new Date()) return NextResponse.json({ error: "Order is unavailable or expired" }, { status: 409 });
  if (session.wallet !== parsed.data.wallet || (order.buyerWallet && order.buyerWallet !== session.wallet)) return NextResponse.json({ error: "This order belongs to a different wallet" }, { status: 403 });
  const treasury = process.env.SOLANA_TREASURY_ADDRESS, mint = process.env.SOLANA_USDC_MINT;
  if (!treasury || !mint) return NextResponse.json({ error: "Solana checkout is not configured on this deployment" }, { status: 503 });
  try {
    const { transaction, lastValidBlockHeight } = await buildUsdcTransfer(parsed.data.wallet, treasury, mint, order.totalMinor * 10_000, order.reference);
    return NextResponse.json({ transaction: transaction.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64"), lastValidBlockHeight });
  } catch { return NextResponse.json({ error: "Could not prepare the Solana payment. Check your wallet and try again." }, { status: 400 }); }
}

import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { PublicKey } from "@solana/web3.js";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
const schema = z.object({ wallet: z.string().min(32).max(64) });
export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid wallet address" }, { status: 400 });
  try { new PublicKey(parsed.data.wallet); } catch { return NextResponse.json({ error: "Invalid Solana public key" }, { status: 400 }); }
  const nonce = randomBytes(24).toString("hex"), expiresAt = new Date(Date.now() + 5 * 60 * 1000);
  const message = ["Sign in to Pass", `Wallet: ${parsed.data.wallet}`, `Nonce: ${nonce}`, `Issued At: ${new Date().toISOString()}`, `Expires At: ${expiresAt.toISOString()}`].join("\n");
  const challenge = await prisma.walletChallenge.create({ data: { address: parsed.data.wallet, message, expiresAt } });
  return NextResponse.json({ challengeId: challenge.id, message, expiresAt });
}

import { NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import nacl from "tweetnacl";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createSessionToken, setSessionCookie } from "@/lib/session";
const schema = z.object({ challengeId: z.string().min(1), wallet: z.string().min(32).max(64), signature: z.string().min(80) });
export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid wallet signature payload" }, { status: 400 });
  const challenge = await prisma.walletChallenge.findUnique({ where: { id: parsed.data.challengeId } });
  if (!challenge || challenge.address !== parsed.data.wallet || challenge.consumedAt || challenge.expiresAt < new Date()) return NextResponse.json({ error: "Wallet challenge expired or already used" }, { status: 409 });
  let valid = false;
  try { valid = nacl.sign.detached.verify(new TextEncoder().encode(challenge.message), Buffer.from(parsed.data.signature, "base64"), new PublicKey(parsed.data.wallet).toBytes()); } catch { valid = false; }
  if (!valid) return NextResponse.json({ error: "Wallet signature is invalid" }, { status: 401 });
  const user = await prisma.$transaction(async tx => {
    const consumed = await tx.walletChallenge.updateMany({ where: { id: challenge.id, consumedAt: null, expiresAt: { gt: new Date() } }, data: { consumedAt: new Date() } });
    if (!consumed.count) throw new Error("CHALLENGE_USED");
    const wallet = await tx.wallet.findUnique({ where: { address: parsed.data.wallet } });
    if (wallet) return tx.user.findUniqueOrThrow({ where: { id: wallet.userId } });
    return tx.user.create({ data: { wallets: { create: { address: parsed.data.wallet, verifiedAt: new Date() } } } });
  }).catch(error => { if (error instanceof Error && error.message === "CHALLENGE_USED") return null; throw error; });
  if (!user) return NextResponse.json({ error: "Wallet challenge already used" }, { status: 409 });
  const token = createSessionToken({ userId: user.id, wallet: parsed.data.wallet, exp: Math.floor(Date.now()/1000) + 60*60*24*7 });
  const response = NextResponse.json({ authenticated: true, wallet: parsed.data.wallet });
  setSessionCookie(response, token);
  return response;
}

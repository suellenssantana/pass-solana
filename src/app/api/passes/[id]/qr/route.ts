import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createQrToken } from "@/lib/qr";
import { readSession } from "@/lib/session";
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const { wallet } = await request.json().catch(() => ({}));
  if (typeof wallet !== "string") return NextResponse.json({ error: "Wallet required" }, { status: 400 });
  const pass = await prisma.pass.findUnique({ where: { id } });
  if (!pass || pass.status !== "ACTIVE" || pass.ownerWallet !== wallet) return NextResponse.json({ error: "Pass unavailable for this wallet" }, { status: 403 });
  const secret = process.env.PASS_QR_SECRET;
  if (!secret || secret.length < 32) return NextResponse.json({ error: "QR signing is not configured" }, { status: 503 });
  const token = createQrToken(pass.id, secret, 45);
  await prisma.pass.update({ where: { id }, data: { qrNonceHash: token.nonceHash, qrExpiresAt: token.expiresAt } });
  return NextResponse.json({ token: token.token, expiresAt: token.expiresAt });
}

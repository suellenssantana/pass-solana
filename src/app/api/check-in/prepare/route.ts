import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { readSession } from "@/lib/session";
import { verifyQrToken } from "@/lib/qr";
import { buildOnchainTicketRedemption } from "@/lib/solana";
import { PASS_PROGRAM_ID } from "@/lib/pass-program";

const schema = z.object({ token: z.string().min(1) });

export async function POST(request: NextRequest) {
  const session = readSession(request);
  if (!session) return NextResponse.json({ error: "Organizer wallet sign-in is required" }, { status: 401 });
  if (!PASS_PROGRAM_ID) return NextResponse.json({ error: "PASS Anchor program is not configured" }, { status: 503 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "QR token required" }, { status: 400 });
  const secret = process.env.PASS_QR_SECRET;
  if (!secret) return NextResponse.json({ error: "QR verification is not configured" }, { status: 503 });
  const qr = verifyQrToken(parsed.data.token, secret);
  if (!qr) return NextResponse.json({ error: "Invalid or expired QR code" }, { status: 400 });

  const pass = await prisma.pass.findUnique({
    where: { id: qr.passId },
    include: { event: { include: { organizer: true } } },
  });
  if (!pass || pass.status !== "ACTIVE"
    || pass.qrNonceHash !== qr.nonceHash
    || !pass.qrExpiresAt
    || pass.qrExpiresAt <= new Date()
    || !pass.chainAsset
    || !pass.event.chainEventId) {
    return NextResponse.json({ error: "Pass is invalid, expired, or not an on-chain ticket" }, { status: 409 });
  }
  if (pass.event.organizer.wallet !== session.wallet) {
    return NextResponse.json({ error: "This wallet is not authorized to check in this event" }, { status: 403 });
  }

  const { transaction, lastValidBlockHeight } = await buildOnchainTicketRedemption({
    organizerAddress: session.wallet,
    assetAddress: pass.chainAsset,
    eventId: pass.event.chainEventId,
  });
  return NextResponse.json({
    transaction: transaction.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64"),
    lastValidBlockHeight,
    blockhash: transaction.recentBlockhash,
    passId: pass.id,
    event: pass.event.title,
  });
}

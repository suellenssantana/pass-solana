import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { readSession } from "@/lib/session";
import { verifyOnchainTicketRedemption } from "@/lib/solana";

const schema = z.object({ passId: z.string().min(1), signature: z.string().min(40) });

export async function POST(request: NextRequest) {
  const session = readSession(request);
  if (!session) return NextResponse.json({ error: "Organizer wallet sign-in is required" }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid check-in confirmation" }, { status: 400 });
  const pass = await prisma.pass.findUnique({
    where: { id: parsed.data.passId },
    include: { event: { include: { organizer: true } } },
  });
  if (!pass || !pass.chainAsset
    || !pass.event.chainEventId) {
    return NextResponse.json({ error: "Pass is invalid or not an on-chain ticket" }, { status: 409 });
  }
  if (pass.event.organizer.wallet !== session.wallet) {
    return NextResponse.json({ error: "This wallet is not authorized to check in this event" }, { status: 403 });
  }

  const verified = await verifyOnchainTicketRedemption({
    signature: parsed.data.signature,
    organizerAddress: session.wallet,
    assetAddress: pass.chainAsset,
    eventId: pass.event.chainEventId,
  });
  if (!verified) return NextResponse.json({ error: "On-chain ticket redemption could not be verified" }, { status: 402 });
  if (pass.status === "CHECKED_IN") {
    return pass.checkInSignature === parsed.data.signature
      ? NextResponse.json({ valid: true, alreadyCheckedIn: true, event: pass.event.title, passId: pass.publicId, signature: parsed.data.signature })
      : NextResponse.json({ error: "This pass was already redeemed in a different transaction" }, { status: 409 });
  }
  if (pass.status !== "ACTIVE") return NextResponse.json({ error: "Pass is not active" }, { status: 409 });

  const result = await prisma.$transaction(async tx => {
    const checked = await tx.pass.updateMany({
      where: {
        id: pass.id,
        status: "ACTIVE",
      },
      data: { status: "CHECKED_IN", checkedInAt: new Date(), checkInSignature: parsed.data.signature, qrNonceHash: null, qrExpiresAt: null },
    });
    if (checked.count !== 1) return false;
    await tx.auditLog.create({
      data: {
        actor: session.wallet,
        action: "ONCHAIN_PASS_CHECKED_IN",
        entityType: "Pass",
        entityId: pass.id,
        metadata: { signature: parsed.data.signature, eventId: pass.eventId },
      },
    });
    return true;
  });
  if (result) return NextResponse.json({ valid: true, event: pass.event.title, passId: pass.publicId, signature: parsed.data.signature });
  const confirmedPass = await prisma.pass.findUnique({ where: { id: pass.id }, select: { status: true, checkInSignature: true } });
  return confirmedPass?.status === "CHECKED_IN" && confirmedPass.checkInSignature === parsed.data.signature
    ? NextResponse.json({ valid: true, alreadyCheckedIn: true, event: pass.event.title, passId: pass.publicId, signature: parsed.data.signature })
    : NextResponse.json({ valid: false, error: "This pass was already redeemed" }, { status: 409 });
}

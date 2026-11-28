import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyQrToken } from "@/lib/qr";
export async function POST(request: NextRequest) {
  const key = request.headers.get("x-checkin-key"), expectedKey = process.env.CHECKIN_API_KEY;
  if (!expectedKey || expectedKey.length < 32 || key !== expectedKey) return NextResponse.json({ error: "Unauthorized scanner" }, { status: 401 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid scan payload" }, { status: 400 });
  const { token, eventId } = body as { token?: unknown; eventId?: unknown };
  if (typeof token !== "string" || token.length > 2048 || (eventId !== undefined && typeof eventId !== "string")) return NextResponse.json({ error: "QR token required" }, { status: 400 });
  const secret = process.env.PASS_QR_SECRET;
  if (!secret) return NextResponse.json({ error: "QR verification is not configured" }, { status: 503 });
  const payload = verifyQrToken(token, secret);
  if (!payload) return NextResponse.json({ valid: false, error: "Invalid or expired QR code" }, { status: 400 });
  const pass = await prisma.pass.findUnique({ where: { id: payload.passId }, include: { event: { select: { id: true, title: true } } } });
  if (!pass || (eventId && eventId !== pass.eventId) || pass.status !== "ACTIVE" || pass.qrNonceHash !== payload.nonceHash || !pass.qrExpiresAt || pass.qrExpiresAt < new Date()) return NextResponse.json({ valid: false, error: "Pass is invalid, expired, or already used" }, { status: 409 });
  const result = await prisma.$transaction(async tx => {
    const checked = await tx.pass.updateMany({ where: { id: pass.id, status: "ACTIVE", qrNonceHash: payload.nonceHash, qrExpiresAt: { gt: new Date() } }, data: { status: "CHECKED_IN", checkedInAt: new Date(), qrNonceHash: null, qrExpiresAt: null } });
    if (checked.count !== 1) return false;
    await tx.auditLog.create({ data: { actor: "scanner", action: "PASS_CHECKED_IN", entityType: "Pass", entityId: pass.id, metadata: { eventId: pass.eventId } } });
    return true;
  });
  return result ? NextResponse.json({ valid: true, event: pass.event.title, passId: pass.publicId }) : NextResponse.json({ valid: false, error: "This pass was already redeemed" }, { status: 409 });
}

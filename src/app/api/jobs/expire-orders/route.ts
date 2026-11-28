import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
async function expire(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 32 || request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const expired = await prisma.order.findMany({ where: { status: "PENDING", expiresAt: { lt: new Date() } }, select: { id: true, eventId: true, quantity: true }, take: 100 });
  let count = 0;
  for (const order of expired) {
    const changed = await prisma.$transaction(async tx => {
      const update = await tx.order.updateMany({ where: { id: order.id, status: "PENDING", expiresAt: { lt: new Date() } }, data: { status: "EXPIRED" } });
      if (!update.count) return false;
      await tx.event.update({ where: { id: order.eventId }, data: { reserved: { decrement: order.quantity } } });
      await tx.auditLog.create({ data: { actor: "reservation-expiry-worker", action: "ORDER_EXPIRED", entityType: "Order", entityId: order.id } });
      return true;
    });
    if (changed) count++;
  }
  return NextResponse.json({ expired: count });
}
export async function GET(request: NextRequest) { return expire(request); }
export async function POST(request: NextRequest) { return expire(request); }

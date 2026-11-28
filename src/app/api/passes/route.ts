import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readSession } from "@/lib/session";
export async function GET(request: NextRequest) {
  const session = readSession(request);
  if (!session) return NextResponse.json({ error: "Wallet session required" }, { status: 401 });
  const passes = await prisma.pass.findMany({ where: { OR: [{ userId: session.userId }, ...(session.wallet ? [{ ownerWallet: session.wallet }] : [])] }, include: { event: { select: { title: true, city: true, country: true, startsAt: true, imageUrl: true, venue: true } } }, orderBy: { createdAt: "desc" } });
  return NextResponse.json({ passes });
}

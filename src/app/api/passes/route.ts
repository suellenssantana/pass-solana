import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readSession } from "@/lib/session";
export async function GET(request: NextRequest) {
  const session = readSession(request);
  if (!session) return NextResponse.json({ error: "Wallet session required" }, { status: 401 });
  const wallet = session.wallet;
  const passes = await prisma.pass.findMany({ where: { ownerWallet: wallet }, include: { event: { select: { title: true, city: true, country: true, startsAt: true, imageUrl: true, venue: true } } }, orderBy: { createdAt: "desc" } });
  return NextResponse.json({ passes });
}

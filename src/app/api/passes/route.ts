import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readSession } from "@/lib/session";
export async function GET(request: NextRequest) {
  const wallet = request.nextUrl.searchParams.get("wallet");
  if (!wallet) return NextResponse.json({ error: "Wallet is required" }, { status: 400 });
  const passes = await prisma.pass.findMany({ where: { ownerWallet: wallet }, include: { event: { select: { title: true, city: true, country: true, startsAt: true, imageUrl: true, venue: true } } }, orderBy: { createdAt: "desc" } });
  return NextResponse.json({ passes });
}

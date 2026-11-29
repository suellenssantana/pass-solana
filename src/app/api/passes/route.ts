import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readSession } from "@/lib/session";
export async function GET(request: NextRequest) {
  const session = readSession(request);
  if (!session) return NextResponse.json({ error: "Sign in with your wallet to view passes" }, { status: 401 });
  const passes = await prisma.pass.findMany({
    where: { ownerWallet: session.wallet },
    select: {
      id: true,
      publicId: true,
      status: true,
      chainAsset: true,
      event: { select: { title: true, city: true, country: true, startsAt: true, imageUrl: true, venue: true } },
      resaleListings: { where: { status: "ACTIVE" }, select: { id: true, priceMinor: true }, take: 1 },
    },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ passes });
}

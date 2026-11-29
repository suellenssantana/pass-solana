import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { PASS_PROGRAM_ID } from "@/lib/pass-program";

export async function GET() {
  if (!process.env.DATABASE_URL || !PASS_PROGRAM_ID) {
    return NextResponse.json({ configured: false, listings: [] });
  }

  const listings = await prisma.resaleListing.findMany({
    where: {
      status: "ACTIVE",
      pass: { status: "LISTED", event: { officialUrl: null } },
    },
    include: {
      pass: {
        select: {
          chainAsset: true,
          event: {
            select: {
              title: true,
              category: true,
              city: true,
              country: true,
              venue: true,
              startsAt: true,
              dateLabel: true,
              imageUrl: true,
            },
          },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({
    configured: true,
    listings: listings.map(listing => ({
      id: listing.id,
      assetAddress: listing.assetAddress,
      sellerWallet: listing.sellerWallet,
      priceMinor: listing.priceMinor,
      createdAt: listing.createdAt,
      event: listing.pass.event,
    })),
  });
}

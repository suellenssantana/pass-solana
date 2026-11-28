import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
export const dynamic = "force-dynamic";
export async function GET() {
  const events = await prisma.event.findMany({ where: { status: "PUBLISHED", startsAt: { gte: new Date(Date.now() - 86400000) } }, orderBy: { startsAt: "asc" }, select: { id: true, slug: true, title: true, description: true, category: true, city: true, country: true, venue: true, startsAt: true, imageUrl: true, currency: true, priceMinor: true, capacity: true, sold: true } });
  return NextResponse.json({ events });
}

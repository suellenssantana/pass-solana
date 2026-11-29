import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(_request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const event = await prisma.event.findFirst({
    where: { slug, status: "PUBLISHED", chainEventId: { not: null } },
    select: { title: true, description: true, imageUrl: true, category: true, city: true, country: true, startsAt: true },
  });
  if (!event) return NextResponse.json({ error: "Event metadata not found" }, { status: 404 });
  return NextResponse.json({
    name: event.title,
    description: event.description,
    image: event.imageUrl,
    attributes: [
      { trait_type: "Category", value: event.category },
      { trait_type: "City", value: event.city },
      { trait_type: "Country", value: event.country },
      { trait_type: "Starts At", value: event.startsAt.toISOString() },
    ],
  }, {
    headers: {
      "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
    },
  });
}

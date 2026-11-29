import { PrismaClient } from "@prisma/client";
import { curatedEventContent } from "../src/lib/curated-events";

const prisma = new PrismaClient();

async function main() {
  const organizer = await prisma.organizer.upsert({ where: { slug: "pass-demo" }, update: {}, create: { name: "Pass Demo", slug: "pass-demo", email: "organizers@pass.global" } });
  await prisma.event.updateMany({
    where: { slug: { in: ["solana-breakpoint-after-hours", "neon-garden-electronic-sessions", "future-of-everything-summit"] } },
    data: { status: "CANCELLED" },
  });

  for (const event of curatedEventContent) {
    const data = {
      ...event,
      startsAt: new Date(event.startsAt),
      priceMinor: 0,
      capacity: 0,
      organizerId: organizer.id,
      status: "PUBLISHED" as const,
    };
    await prisma.event.upsert({ where: { slug: event.slug }, update: data, create: data });
  }
}

main().finally(async () => prisma.$disconnect());

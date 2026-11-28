import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();
async function main() {
  const organizer = await prisma.organizer.upsert({ where: { slug: "pass-demo" }, update: {}, create: { name: "Pass Demo", slug: "pass-demo", email: "organizers@pass.global" } });
  const events = [
    { slug: "solana-breakpoint-after-hours", title: "Solana Breakpoint After Hours", description: "A night connecting builders, founders and the Solana community.", category: "Web3", city: "Abu Dhabi", country: "UAE", venue: "Demo venue", startsAt: new Date("2026-12-11T20:00:00Z"), imageUrl: "https://images.unsplash.com/photo-1506157786151-b8491531f063?auto=format&fit=crop&w=1200&q=85", priceMinor: 0, capacity: 500 },
    { slug: "neon-garden-electronic-sessions", title: "Neon Garden — Electronic Sessions", description: "An immersive electronic music experience in the heart of the city.", category: "Music", city: "São Paulo", country: "Brazil", venue: "Demo venue", startsAt: new Date("2026-12-06T21:00:00Z"), imageUrl: "https://images.unsplash.com/photo-1470229722913-7c0e2dbbafd3?auto=format&fit=crop&w=1200&q=85", priceMinor: 24000000, capacity: 300 },
    { slug: "future-of-everything-summit", title: "Future of Everything Summit", description: "Ideas, technology and the people building what comes next.", category: "Conference", city: "Lisbon", country: "Portugal", venue: "Demo venue", startsAt: new Date("2027-01-18T10:00:00Z"), imageUrl: "https://images.unsplash.com/photo-1540575467063-178a50c2df87?auto=format&fit=crop&w=1200&q=85", priceMinor: 45000000, capacity: 800 }
  ];
  for (const event of events) await prisma.event.upsert({ where: { slug: event.slug }, update: {}, create: { ...event, organizerId: organizer.id } });
}
main().finally(async () => prisma.$disconnect());

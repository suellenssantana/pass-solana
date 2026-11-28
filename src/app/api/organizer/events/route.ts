import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
const schema = z.object({ title: z.string().min(3).max(120), description: z.string().min(10).max(3000), category: z.string().min(2).max(40), city: z.string().min(2).max(80), country: z.string().min(2).max(80), venue: z.string().max(160).optional(), startsAt: z.iso.datetime(), imageUrl: z.url(), price: z.number().min(0).max(100000), capacity: z.number().int().min(1).max(1000000) });
function authorized(request: NextRequest) { const key = process.env.ORGANIZER_API_KEY; return !!key && key.length >= 32 && request.headers.get("x-organizer-key") === key; }
export async function GET(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized organizer" }, { status: 401 });
  const events = await prisma.event.findMany({ where: { organizer: { slug: "pass-demo" } }, orderBy: { createdAt: "desc" } });
  return NextResponse.json({ events });
}
export async function POST(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized organizer" }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid event details", details: parsed.error.flatten() }, { status: 400 });
  const input = parsed.data;
  if (new Date(input.startsAt) <= new Date()) return NextResponse.json({ error: "Event date must be in the future" }, { status: 400 });
  const organizer = await prisma.organizer.upsert({ where: { slug: "pass-demo" }, update: {}, create: { name: process.env.ORGANIZER_NAME || "Pass Organizer", slug: "pass-demo", email: process.env.ORGANIZER_EMAIL || "organizers@pass.global" } });
  const slug = input.title.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "-" + randomUUID().slice(0, 6);
  const event = await prisma.event.create({ data: { slug, title: input.title, description: input.description, category: input.category, city: input.city, country: input.country, venue: input.venue, startsAt: new Date(input.startsAt), imageUrl: input.imageUrl, priceMinor: Math.round(input.price * 100), capacity: input.capacity, organizerId: organizer.id, status: "PUBLISHED" } });
  await prisma.auditLog.create({ data: { actor: "organizer-api-key", action: "EVENT_CREATED", entityType: "Event", entityId: event.id } });
  return NextResponse.json({ event }, { status: 201 });
}

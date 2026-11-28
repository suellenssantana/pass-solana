import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readSession } from "@/lib/session";
export async function GET(request: NextRequest) {
  const session = readSession(request);
  if (!session) return NextResponse.json({ error: "Sign-in required" }, { status: 401 });
  const sessionId = request.nextUrl.searchParams.get("session_id");
  if (!sessionId) return NextResponse.json({ error: "Checkout session is required" }, { status: 400 });
  const order = await prisma.order.findFirst({ where: { stripeSessionId: sessionId, userId: session.userId }, select: { status: true, id: true, passes: { select: { id: true } } } });
  if (!order) return NextResponse.json({ error: "Checkout not found" }, { status: 404 });
  return NextResponse.json({ status: order.status, passCount: order.passes.length });
}

import { NextRequest, NextResponse } from "next/server";
import { readSession } from "@/lib/session";
export async function GET(request: NextRequest) {
  const session = readSession(request);
  return NextResponse.json({ authenticated: !!session, wallet: session?.wallet || null });
}

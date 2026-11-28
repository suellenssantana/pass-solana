import { NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createSessionToken, setSessionCookie } from "@/lib/session";
const schema = z.object({ email: z.email().max(254), code: z.string().regex(/^\d{6}$/) });
const digest = (code: string) => createHmac("sha256", process.env.SESSION_SECRET || "invalid").update(code).digest();
export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter the six-digit code sent to your email" }, { status: 400 });
  const email = parsed.data.email.toLowerCase();
  const challenge = await prisma.emailChallenge.findFirst({ where: { email, consumedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" } });
  if (!challenge) return NextResponse.json({ error: "Code expired. Request a new one." }, { status: 410 });
  if (challenge.attempts >= 5) return NextResponse.json({ error: "Too many attempts. Request a new code." }, { status: 429 });
  const expected = Buffer.from(challenge.codeHash, "hex"), actual = digest(parsed.data.code);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    await prisma.emailChallenge.updateMany({ where: { id: challenge.id, attempts: { lt: 5 }, consumedAt: null }, data: { attempts: { increment: 1 } } });
    return NextResponse.json({ error: "Incorrect sign-in code" }, { status: 401 });
  }
  const user = await prisma.$transaction(async tx => {
    const consumed = await tx.emailChallenge.updateMany({ where: { id: challenge.id, consumedAt: null, expiresAt: { gt: new Date() } }, data: { consumedAt: new Date() } });
    if (!consumed.count) return null;
    return tx.user.upsert({ where: { email }, update: {}, create: { email } });
  });
  if (!user) return NextResponse.json({ error: "Code already used. Request a new one." }, { status: 409 });
  const token = createSessionToken({ userId: user.id, email, exp: Math.floor(Date.now()/1000) + 60*60*24*7 });
  const response = NextResponse.json({ authenticated: true, email });
  setSessionCookie(response, token);
  return response;
}

import { NextResponse } from "next/server";
import { createHmac, randomInt } from "node:crypto";
import { z } from "zod";
import { Resend } from "resend";
import { prisma } from "@/lib/prisma";
const schema = z.object({ email: z.email().max(254) });
const digest = (code: string) => createHmac("sha256", process.env.SESSION_SECRET || "invalid").update(code).digest("hex");
export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter a valid email address" }, { status: 400 });
  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM || !process.env.SESSION_SECRET) return NextResponse.json({ error: "Email sign-in is not configured on this deployment" }, { status: 503 });
  const email = parsed.data.email.toLowerCase();
  const recent = await prisma.emailChallenge.findFirst({ where: { email, createdAt: { gt: new Date(Date.now() - 60_000) } } });
  if (recent) return NextResponse.json({ error: "Wait one minute before requesting another code" }, { status: 429 });
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await prisma.emailChallenge.create({ data: { email, codeHash: digest(code), expiresAt: new Date(Date.now() + 10 * 60 * 1000) } });
  const resend = new Resend(process.env.RESEND_API_KEY);
  const sent = await resend.emails.send({ from: process.env.EMAIL_FROM, to: email, subject: "Your Pass sign-in code", html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;color:#171923"><h1>Sign in to Pass</h1><p>Use this one-time code to continue:</p><p style="font-size:32px;font-weight:700;letter-spacing:8px">${code}</p><p>This code expires in 10 minutes. If you did not request it, ignore this email.</p></div>` });
  if (sent.error) return NextResponse.json({ error: "Could not send sign-in email. Try again later." }, { status: 502 });
  return NextResponse.json({ sent: true, expiresInSeconds: 600 });
}

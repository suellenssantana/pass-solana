import { createHmac, timingSafeEqual } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
const COOKIE = "pass_session";
type Session = { userId: string; wallet?: string; email?: string; exp: number };
function secret() { const value = process.env.SESSION_SECRET; if (!value || value.length < 32) throw new Error("SESSION_SECRET must contain at least 32 characters"); return value; }
function sign(payload: string) { return createHmac("sha256", secret()).update(payload).digest("base64url"); }
export function createSessionToken(session: Session) { const payload = Buffer.from(JSON.stringify(session)).toString("base64url"); return payload + "." + sign(payload); }
export function readSession(request: NextRequest): Session | null {
  const token = request.cookies.get(COOKIE)?.value; if (!token) return null;
  const [payload, signature] = token.split("."); if (!payload || !signature) return null;
  const expected = Buffer.from(sign(payload)), actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  try { const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Session; return data.exp > Math.floor(Date.now()/1000) ? data : null; } catch { return null; }
}
export function setSessionCookie(response: NextResponse, token: string) {
  response.cookies.set(COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: 60 * 60 * 24 * 7 });
}
export function clearSessionCookie(response: NextResponse) { response.cookies.set(COOKIE, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: 0 }); }

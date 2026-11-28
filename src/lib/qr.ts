import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
const b64 = (value: string) => Buffer.from(value).toString("base64url");
export function createQrToken(passId: string, secret: string, ttlSeconds = 45) {
  const nonce = randomBytes(24).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = b64(JSON.stringify({ passId, nonce, exp }));
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");
  return { token: `${payload}.${signature}`, nonceHash: createHash("sha256").update(nonce).digest("hex"), expiresAt: new Date(exp * 1000) };
}
export function verifyQrToken(token: string, secret: string) {
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  const expected = createHmac("sha256", secret).update(payload).digest();
  let received: Buffer;
  try { received = Buffer.from(signature, "base64url"); } catch { return null; }
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { passId: string; nonce: string; exp: number };
    if (!data.passId || !data.nonce || data.exp < Math.floor(Date.now() / 1000)) return null;
    return { ...data, nonceHash: createHash("sha256").update(data.nonce).digest("hex") };
  } catch { return null; }
}

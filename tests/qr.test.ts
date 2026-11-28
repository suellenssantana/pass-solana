import test from "node:test";
import assert from "node:assert/strict";
import { createQrToken, verifyQrToken } from "../src/lib/qr";

const secret = "unit-test-secret-that-is-at-least-32-characters-long";

test("signed QR token verifies before expiry", () => {
  const issued = createQrToken("pass_123", secret, 45);
  const verified = verifyQrToken(issued.token, secret);
  assert.ok(verified);
  assert.equal(verified.passId, "pass_123");
  assert.equal(verified.nonceHash, issued.nonceHash);
});

test("tampered QR token is rejected", () => {
  const issued = createQrToken("pass_123", secret, 45);
  const [payload, signature] = issued.token.split(".");
  const tampered = (payload.startsWith("A") ? "B" : "A") + payload.slice(1) + "." + signature;
  assert.equal(verifyQrToken(tampered, secret), null);
});

test("expired QR token is rejected", () => {
  const issued = createQrToken("pass_123", secret, -1);
  assert.equal(verifyQrToken(issued.token, secret), null);
});

test("QR token signed with a different secret is rejected", () => {
  const issued = createQrToken("pass_123", secret, 45);
  assert.equal(verifyQrToken(issued.token, "different-secret-with-at-least-32-characters"), null);
});

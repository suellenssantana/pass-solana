# Security baseline and current limitations

## Implemented controls
- No seed phrase or private key is requested or stored.
- Wallet ownership is established by a one-time challenge signed by the wallet.
- Email sign-in uses expiring one-time codes; codes are stored as keyed hashes.
- Sessions use an HMAC-signed, HTTP-only, SameSite cookie.
- API inputs are schema-validated.
- Solana payment is checked server-side for successful execution, token mint, amount, authority, treasury destination ownership and unique order memo.
- Stripe webhook signatures are verified against the raw request body.
- Inventory is reserved transactionally.
- QR credentials are HMAC-signed, nonce-backed and short-lived; only the nonce hash is stored.
- Check-in uses a conditional atomic update so a pass can be redeemed only once.
- Audit records are written for event creation, payment and redemption.

## Known gaps before production
- No rate limiting or abuse detection on OTP, wallet challenge, checkout or check-in endpoints.
- Organizer and scanner access use shared API keys; implement individual staff accounts, RBAC, key rotation and scoped event permissions.
- Reservation expiry endpoint and Vercel Cron schedule are present; configure `CRON_SECRET` and monitor execution. Payment reconciliation for delayed/failed payments is still missing.
- No on-chain ticket mint/transfer/redemption program yet; current passes are database records.
- No independent smart-contract review, penetration test, dependency audit or formal threat model.
- Email OTP requires Resend configuration; add attempt limits, resend cooldowns and abuse monitoring.
- Review CSRF/origin policy, cookie/session revocation, privacy retention, international data protection and payment/tax obligations.
- Add idempotency keys and robust retry/reconciliation for every provider and chain operation.
- Mainnet and real-money use are explicitly out of scope.

This document is not a security audit or a guarantee of safety.

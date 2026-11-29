# Security baseline

- Never request, transmit, log or store seed phrases or private keys.
- Verify wallet ownership with a one-time nonce challenge.
- Validate every request and authorize organizer/event/staff scope server-side.
- Verify Solana signature, finalized commitment, cluster, USDC mint, destination, amount, event configuration and freshness.
- Verify fiat webhook signatures against raw body; enforce idempotency and replay protection.
- Issue only after confirmed payment; reserve inventory transactionally and expire abandoned reservations.
- Enforce unique redemption in database and program; concurrent scans must have one winner.
- Use short-lived signed QR payloads; rotate them and never expose reusable ticket secrets.
- Keep secrets in a secret manager; never commit .env files.
- Audit privileged actions; redact personal and payment data.
- Rate-limit auth, checkout, scan and recovery endpoints.
- Before mainnet: independent smart-contract review, dependency audit and incident response plan.

## Implemented Devnet contract scope

- `buy_ticket` performs a checked SPL Token transfer of the fixed Devnet USDC mint and creates a Metaplex Core asset in the same transaction.
- A `TicketRecord` PDA prevents duplicate `redeem_ticket` calls; redemption freezes the Core asset through its Permanent Freeze Delegate.
- The web flow constructs and verifies these instructions, but no CPI integration test or Devnet deployment has been completed.

This is a baseline, not a security audit or guarantee.

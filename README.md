# Pass

**Your world. One Pass away.** A global event discovery and ticketing platform with a consumer experience, organizer workspace and entry verification built around Solana.

> Dev3Pack hackathon · Full-stack foundation · Solana Devnet

## Product decisions
- **Market:** global
- **Payments:** Solana USDC and fiat/card (Stripe Checkout adapter)
- **Identity:** wallet signature authentication and email one-time-code authentication
- **Experience:** event discovery, My Passes, organizer event publishing and staff check-in
- **Architecture:** Next.js modular monolith, PostgreSQL and Prisma

Read [Product Definition](docs/PRODUCT.md), [Architecture](docs/ARCHITECTURE.md) and [Security baseline](docs/SECURITY.md).

## Implemented in this branch
- Next.js App Router application with responsive event discovery UI and database-backed event feed.
- Prisma data model for users, wallet/email challenges, organizers, events, orders, payments, passes and audit logs.
- Wallet authentication using a one-time challenge, signed by the wallet and stored in an HTTP-only session cookie.
- Email OTP authentication through Resend.
- Transactional inventory reservation when creating an order.
- Solana Devnet USDC checkout transaction preparation, unique order memo and server-side transaction verification.
- Stripe hosted Checkout adapter and raw-body webhook signature verification.
- Pass library with short-lived HMAC-signed QR tokens.
- Server-side, one-time check-in redemption using an atomic database update.
- Organizer event publishing endpoint protected by a server-side API key.
- Free RSVP flow with transactional inventory accounting.
- Scheduled pending-order expiry endpoint with Vercel Cron configuration.
- Seed data for demo events.

## Important scope boundary
This is a hackathon MVP foundation, **not production-ready ticketing infrastructure**. The current pass is a database-backed credential with a signed, expiring QR; **an Anchor program / on-chain ticket asset minting and transfer is not implemented yet**. Ticket transfer, refunds, marketplace, automated email receipts, camera-based QR scanning, organizer RBAC, rate limiting, observability and formal security review remain open. Stripe and email require provider credentials. Solana checkout requires a Devnet treasury and USDC mint configured on the server. No mainnet use.

The shared organizer and scanner API keys are an MVP access gate, not a substitute for production identity and role-based access control. Do not use real customer funds or production events.

## Run locally
Requirements: Node.js 20+, PostgreSQL 15+.

```bash
npm install
cp .env.example .env
# Set DATABASE_URL and generate independent secrets in .env
npm run db:push
npm run db:seed
npm run dev
```

Open http://localhost:3000.

## Checks
```bash
npm run typecheck
npm run build
```

## Configure integrations
- **Wallet:** Phantom or Solflare on Solana Devnet.
- **USDC:** set `SOLANA_RPC_URL`, `SOLANA_TREASURY_ADDRESS` and `SOLANA_USDC_MINT`. The server verifies token mint, destination owner, amount, signer, order-specific memo and transaction status before issuing passes.
- **Stripe:** set `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and `APP_URL`; configure `/api/webhooks/stripe` in Stripe.
- **Email OTP:** verify a sending domain in Resend and set `RESEND_API_KEY` and `EMAIL_FROM`.
- **QR / sessions:** generate separate random 32+ character values for `SESSION_SECRET` and `PASS_QR_SECRET`.
- **Organizer / check-in:** configure separate random values for `ORGANIZER_API_KEY` and `CHECKIN_API_KEY`.

All secret keys belong only in the server environment. Never commit `.env`. Configure `CRON_SECRET` for the scheduled reservation-expiry route (`POST/GET /api/jobs/expire-orders`); Vercel Cron sends the matching bearer authorization when the environment variable is present.

## Product roadmap
1. Complete on-chain ticket program and devnet deployment (Anchor or an audited Solana asset standard).
2. Bind ticket issuance, transfer restrictions and redemption to on-chain state.
3. Camera scanner, staff accounts, organizer RBAC and audit dashboard.
4. Expiration worker, refund/transfer workflows, webhook reconciliation and rate limiting.
5. Integration/e2e tests, threat modeling, accessibility and production deployment.
6. Independent smart-contract and application security review before mainnet.

## License
Not yet selected. All rights reserved until a license is added.

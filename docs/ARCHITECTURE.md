# Architecture

## Current implementation
A modular monolith is the deliberate MVP choice. The product has a Next.js 15 App Router application, API route handlers, PostgreSQL and Prisma. This keeps attendee, organizer and check-in flows in one deployable system without premature microservices.

- **Web:** Next.js, React 18, TypeScript and responsive CSS.
- **API:** Next.js route handlers with Zod request validation.
- **Database:** PostgreSQL + Prisma. Core entities include users, wallet/email challenges, wallets, organizers, events, orders, payments, passes and audit logs.
- **Identity:** wallet signature challenge or email OTP; both establish a signed, HTTP-only session cookie.
- **Payments:** Solana SPL USDC transaction preparation and server-side verification; Stripe hosted Checkout with signed webhook processing.
- **Passes:** database-backed pass records and short-lived HMAC-signed QR credentials.
- **Check-in:** scanner API key, QR signature/expiry verification and conditional atomic update to guarantee one redemption.
- **Organizer:** event publishing endpoint protected by an organizer API key.
- **Runtime:** Node.js 20+, deployable to a Next.js-compatible host with managed PostgreSQL.

## Trust boundaries
The browser is untrusted. It never decides that an order is paid or a ticket is valid. The API verifies wallet signatures, payment transactions and Stripe webhook signatures. Pass ownership is tied to the authenticated user/wallet. Check-in validates the signed QR, stored nonce hash, expiry and current pass status before atomically changing the state.

The QR token is short-lived and contains a random nonce. Only its hash is stored. A successful scan clears the nonce and changes the pass state to CHECKED_IN, so a copied token cannot be redeemed twice.

## Solana payment flow
1. Server reserves inventory and creates a time-limited pending order.
2. Server creates an unsigned USDC transfer transaction to the configured treasury, including an order-specific Memo instruction.
3. Wallet signs and submits the transaction on Devnet.
4. Server fetches the parsed transaction and checks successful execution, token mint, authority, amount, treasury token-account ownership and order memo.
5. In one database transaction, order is marked paid, reservation is converted to sold inventory, payment is recorded and pass records are issued.

The current implementation uses USDC as the settlement rail. It does **not** mint the ticket as an on-chain NFT/token yet. That is a separate program deliverable.

## Fiat flow
1. Server reserves inventory and creates a pending order.
2. Stripe Checkout session is created server-side.
3. Stripe calls `/api/webhooks/stripe`; the raw request body and signature are verified.
4. The webhook is idempotent against the order state and creates the pass records only after a successful checkout event.

## Current API surface
- `GET /api/events`, `POST /api/events/:id/rsvp`
- `POST /api/auth/challenge`, `POST /api/auth/verify`, `GET /api/auth/session`, `POST /api/auth/logout`
- `POST /api/auth/email/challenge`, `POST /api/auth/email/verify`
- `POST /api/orders`
- `POST /api/orders/:id/solana`, `POST /api/orders/:id/confirm`
- `POST /api/orders/:id/stripe`, `POST /api/webhooks/stripe`
- `GET /api/passes`, `POST /api/passes/:id/qr`
- `POST /api/check-in`
- `GET/POST /api/organizer/events`
- `GET /api/checkout/status`, `GET/POST /api/jobs/expire-orders`

## Required next architecture increments
- Anchor program or an audited Solana asset standard for on-chain ticket issuance, transfer rules and redemption.
- Payment reconciliation worker and monitoring for scheduled reservation expiry.
- Per-organizer and per-staff identities with RBAC (replace shared MVP API keys).
- Rate limits for OTP, wallet challenges, checkout and scanning.
- Camera-based scanner and offline/poor-network strategy.
- Durable metadata storage; no personal data on-chain.
- Monitoring, structured operational dashboards and incident response.

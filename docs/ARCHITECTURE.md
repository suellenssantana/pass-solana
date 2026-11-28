# Architecture

## Target architecture
- Web: React + TypeScript + Vite; accessible attendee experience and organizer/staff workspaces.
- API: TypeScript service (Fastify/NestJS), schema validation, auth, RBAC, rate limits and structured logs.
- Database: PostgreSQL for users, linked wallets, organizers, events, tiers, reservations, orders, payments, passes, check-ins and audit events.
- Queue: webhook processing, email delivery and chain confirmation tracking.
- Solana: Anchor program for event authority, ticket issuance/transfer/redemption, with PDA-derived event/ticket accounts. Token standard and program design require a separate technical decision and tests.
- Storage: durable content-addressed metadata; no PII on-chain.
- Payments: adapters for Solana USDC and hosted fiat checkout.

## Trust boundaries
Browser input is untrusted. API verifies identity and authorization. Payment provider and Solana observations are independently verified. Program enforces authority and replay protection. Staff scanner uses short-lived signed scan credentials.

## Suggested monorepo
apps/web, apps/api, apps/checkin; packages/domain, packages/solana, packages/payments, packages/config; programs/pass; docs.

## Delivery sequence
1. Product foundation and demo UI (current scaffold).
2. Domain model, API contracts, Postgres migrations and integration tests.
3. Solana program design, Anchor tests, security review and devnet deployment.
4. Wallet auth + USDC verification; fiat checkout and webhook verification.
5. Organizer console, scanner, transfer/refund policy and observability.
6. Security review, concurrency tests, CI and production runbook.

## Production blockers
Program deployment and audited code; RPC provider; metadata storage; authentication provider; payment merchant account and webhook secret; treasury/payout operations; legal, tax and privacy policy per launch market. Checkout remains demo-only until these exist.

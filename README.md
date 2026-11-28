# Pass

**Your world. One Pass away.** A global event discovery and ticketing experience designed around verifiable, portable digital passes on Solana.

> Dev3Pack hackathon build · November 2026 · Early MVP scaffold

## Product
Pass brings event discovery, ticket ownership and entry verification into one experience. Attendees can discover events around the world, choose crypto or familiar payment rails, and carry verifiable passes. Organizers can publish events, manage inventory and validate entry.

### Product decisions
- **Market:** global
- **Payments:** both crypto (Solana/USDC) and fiat/card
- **Identity:** both wallet-native and optional email/social
- **Experience:** consumer discovery and organizer/check-in utilities

See [Product Definition](docs/PRODUCT.md), [Architecture](docs/ARCHITECTURE.md) and [Security baseline](docs/SECURITY.md).

## Current MVP
- Responsive event discovery landing page
- Search and category filters
- Event detail modal and ticket CTA
- Demo wallet/email identity entry points (clearly not connected to providers)
- Organizer positioning and email waitlist interaction (client-side demo only)
- Product, architecture and security documentation

**Important:** this is an interactive frontend scaffold, not yet an end-to-end ticketing system. No real wallet is connected, no payment is collected, no ticket is minted, and no check-in is verified. Demo events are illustrative. Do not use for real sales or entry.

## Run locally
Requirements: Node.js 20+

```bash
npm install
cp .env.example .env
npm run dev
```

Production build:

```bash
npm run typecheck
npm run build
npm run preview
```

## Configuration
See [.env.example](.env.example). Never commit secrets. The public Vite environment must contain public configuration only; provider secrets belong in a backend secret manager.

## Roadmap
1. Domain model, API contracts, PostgreSQL schema and migrations.
2. Solana Anchor program with event/ticket authority, issuance, transfer policy and replay-resistant redemption; test locally and on devnet.
3. Wallet adapter integration and server-verified wallet signature challenges.
4. USDC payment verification (mint, amount, destination, reference, finalized signature) and hosted fiat checkout with signed, idempotent webhooks.
5. Organizer console, inventory reservation, staff scanner and atomic check-in.
6. Integration/e2e tests, monitoring, threat review and deployment runbook.

## Security principles
Never request seed phrases. Never issue a pass based only on client claims. Verify settlement server-side. Make payment webhooks idempotent. Enforce single-use redemption under concurrency. Complete an independent smart-contract review before mainnet.

## License
Not yet selected. All rights reserved until a license is added.

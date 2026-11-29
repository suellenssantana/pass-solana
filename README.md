# PASS

**Your world. One Pass away.** PASS is an event discovery and ticketing MVP using Next.js, PostgreSQL, Prisma and Solana Devnet.

## Current implementation

- Event discovery with search and category filters, including a read-only
  curated catalog when the database is not configured.
- An interactive resale demo: after wallet-signature authentication, users can
  simulate purchases, list a demo pass at a fixed price, cancel that listing,
  and simulate purchase by another wallet in the same browser. Demo state is
  browser-local; no payment, asset transfer, or admission credential is created.
- Wallet connection through Solana wallet adapters.
- Wallet-signature challenge and session-cookie authentication.
- Ticket-order reservation with inventory checks.
- Wallet-signature-protected event publishing that initializes fixed event configuration on Solana Devnet.
- On-chain purchase that transfers USDC and mints a Metaplex Core asset atomically, followed by server verification and database reconciliation.
- Stripe Checkout and webhook code paths (require Stripe configuration and end-to-end validation).
- Pass records stored in PostgreSQL, with short-lived signed QR codes and atomic check-in.
- Fixed-price resale instructions in the Anchor program, with database-backed
  listing and ownership reconciliation in the web app.
- An Anchor program that atomically transfers Devnet USDC and creates a Metaplex Core ticket asset, plus one-time on-chain redemption that freezes the asset.

**Important limitations:** on-chain event creation, checkout, check-in, and fixed-price resale are implemented in code but have not yet been exercised against a deployed Devnet program or independently reviewed. The demo resale flow is browser-local and can only be shared between wallets using the same browser; it is not a real marketplace. Demo QR codes are not signed for check-in and do not grant admission. Camera scanning is implemented but has not been validated on physical devices. There is no organizer/staff RBAC or email login. Stripe orders are not linked to wallet-owned passes, and free RSVP is not implemented. Curated third-party listings are discovery-only and do not represent PASS ticket inventory or valid admission. Do not use this MVP for real ticket sales or event access.

### Try the simulated resale flow

1. Connect a wallet and open a sample listing in the marketplace.
2. Select **Enter demo mode** in My Passes or sign the demo message during checkout. The signature is verified in the browser; no backend session, transaction signing, or funds are required.
3. The sample pass appears in **My Passes**, which is scoped to the signed-in wallet.
4. Set a demo resale price and list the pass. It appears in the browser-only demo resale section.
5. To simulate a third-party purchase, connect and sign in with a different wallet in the same browser, then buy the demo listing.

Every step is labeled as a demo. This flow uses browser storage for simulated
passes and listings; it does not create a server session, call payment providers,
or write a ticket to Solana. Real on-chain resale is a separate Devnet-only code
path and requires program deployment and end-to-end testing.

## Requirements

- Node.js 20+
- PostgreSQL
- A Solana wallet funded on Devnet for USDC checkout
- Rust 1.89+ and Anchor CLI 1.2.2 to build the program

## Local setup

```bash
npm ci
cp .env.example .env
```

Set `DATABASE_URL`, `SESSION_SECRET`, and `PASS_QR_SECRET` in `.env`. The two signing secrets must contain at least 32 characters. After deploying the Anchor program to Devnet, set its program address in both `PASS_PROGRAM_ID` and `NEXT_PUBLIC_PASS_PROGRAM_ID`, and configure the Devnet `SOLANA_TREASURY_ADDRESS`. The USDC mint is fixed to the Devnet mint in the program.

Initialize the database and start the app:

```bash
npm run db:generate
npm run db:deploy
npm run db:seed
npm run dev
```

The app runs at `http://localhost:3000`. Set `APP_URL` to the canonical app origin; use a public HTTPS URL for shared Devnet event metadata and production. To enable card checkout, configure `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`.

Use `npm run db:migrate` during development to create migrations after schema changes. Apply committed migrations in deploy environments with `npm run db:deploy`.

Build the on-chain program and run its unit tests:

```bash
anchor build
cargo test -p pass_ticket
cargo fmt --all -- --check
```

The generated program keypair under `target/deploy` is ignored by Git. Never commit it. The CLI currently has a mainnet RPC configured locally; explicitly select Devnet and confirm the deployment authority and funded wallet before any deployment command. Never deploy this prototype to mainnet.

## Validation

```bash
npm run typecheck
npm run build
```

CI runs the web typecheck/build and the Anchor program's Rust unit tests. The program does not yet have local-validator CPI integration tests.

## Security notes

- Never request or store wallet seed phrases or private keys.
- Wallet-owned passes and QR generation require a verified wallet-signature session.
- QR credentials are short-lived and check-in redemption is atomic and single-use.
- Solana payment confirmation requires a finalized `buy_ticket` instruction for the configured on-chain event, the expected buyer and ticket PDA, and a Metaplex Core asset owned by the Core program.
- Organizer check-in requires a finalized `redeem_ticket` instruction signed by the event organizer; the web flow records the finalized signature to support safe confirmation retries.
- The Anchor program fixes its payment mint to Devnet USDC and freezes redeemed Core assets; it is not deployed or independently reviewed.
- PASS has not had an independent smart-contract or application security review. Do not use it on mainnet or for real payments.

## Product and architecture

See [Product Definition](docs/PRODUCT.md), [Architecture](docs/ARCHITECTURE.md), [Security baseline](docs/SECURITY.md), and the [Vercel + Neon deployment guide](docs/DEPLOYMENT.md).
See [Event curation and official sources](docs/EVENT-CURATION.md) for listing provenance and ticketing boundaries.

## License

Not yet selected. All rights reserved until a license is added.

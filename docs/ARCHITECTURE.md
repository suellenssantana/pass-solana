# Architecture

## Current implementation

- **Web:** Next.js App Router, React, TypeScript, Solana wallet adapters.
- **API:** Next.js route handlers with Zod validation, wallet-signature sessions, order APIs, Stripe webhook handling, short-lived QR tokens, and check-in redemption.
- **Database:** PostgreSQL and Prisma models for identity, events, orders, payments, passes, resale listings, challenges, and audit logs. Migrations are in `prisma/migrations`.
- **Solana program:** Anchor program in `programs/pass_ticket`, using Metaplex Core assets and SPL Token Devnet USDC.

## On-chain ticket lifecycle

1. An organizer calls `create_event`; the program creates an `EventConfig` PDA that fixes supply, price, metadata URI, treasury, and the Devnet USDC mint.
2. A buyer calls `buy_ticket`; one atomic instruction transfers the exact configured USDC price to the treasury and creates a Metaplex Core asset owned by the buyer. A `TicketRecord` PDA tracks the asset and event supply.
3. Before redemption, the owner can call `list_ticket` to place the asset in a program-controlled listing PDA at a fixed USDC price. `cancel_listing` returns it to the seller; `buy_resale` atomically pays the seller and transfers the asset to the buyer.
4. The organizer calls `redeem_ticket`; the program marks the ticket record as checked in and uses its PDA authority to freeze the Core asset with its Permanent Freeze Delegate. A second redemption fails.

The program currently supports one ticket per purchase instruction. Resale is fixed-price only; refunds and organizer staff-management instructions are not implemented.

## Simulated resale

The interactive demo provides a separate browser-local path for purchase, listing,
cancellation, and simulated third-party purchase. A wallet signs a one-time demo
message that is verified locally before its demo passes appear in **My Passes**;
this is not a server session. The demo-only wallet session is held in tab-scoped
session storage and expires after 30 minutes. Demo records are filtered by wallet
address in the UI and are not written to the database or Solana. Simulated
listings can be bought by a different signed wallet in the same browser only;
local storage is not a trusted ticket ledger. The flow does not collect funds
and its rotating QR is explicitly not valid for admission.

## Trust boundaries and controls

- Browser input is untrusted; API handlers validate request payloads.
- Wallet ownership uses one-time challenges and signed session cookies.
- Event publishing verifies the finalized event PDA against the signed wallet and submitted configuration.
- USDC settlement occurs inside `buy_ticket`; the API only marks an order paid after confirming the finalized program instruction, ticket PDA, and Core asset account.
- Core asset creation and USDC transfer are atomic when `buy_ticket` is called directly.
- Real resale uses the program's listing PDA as temporary asset authority; USDC payment and asset transfer happen in the same program instruction. The web app verifies finalized transaction instructions before reconciling its database.
- QR credentials are short-lived and signed; check-in redemption uses a conditional database update.
- The Anchor program separately records on-chain redemption and freezes the Core asset.

## Delivery order

1. Deploy to Devnet and validate event publishing, purchase, resale listing, cancellation, resale purchase, and asset ownership using test wallets.
2. Deploy to Devnet and validate the organizer-authorized QR check-in and redeemed asset state.
3. Validate camera scanning on target devices, then add organizer/staff access control, refund, and transfer policies.
4. Add CPI integration tests and perform a contract/security review before any production use.

## Production blockers

The program has not been deployed or independently audited. On-chain creation, purchase, resale, and redemption have not been run against Devnet. There is no public deployment, production RPC provider, staff RBAC, fiat-to-pass ownership flow, or incident-response runbook.

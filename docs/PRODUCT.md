# Pass — Product Definition

## Vision
A global event discovery and ticketing platform where access is represented by verifiable digital passes on Solana. Reduce counterfeit tickets and payment friction while giving organizers control and attendees portable proof of access.

## Audiences
- Attendees: discover events worldwide, pay with crypto or familiar payment rails, hold and transfer tickets, prove access at entry.
- Organizers: publish events, configure ticket tiers and supply, manage transfers, validate entry and inspect attendance.
- Gate staff: scan short-lived QR credentials and redeem a ticket exactly once.

## Decisions
- Global-first; locale-aware dates, currencies and language.
- Payments BOTH: stablecoin/wallet and fiat/card checkout.
- Identity BOTH: wallet-native and optional email/social identity.
- Visual BOTH: consumer discovery plus utility-first organizer/check-in tools.
- Non-custodial by default; never request seed phrases or store private keys.

## Core journeys
Attendee: browse -> event detail -> tier/quantity -> wallet or email auth -> checkout -> verified payment -> pass issuance -> pass library -> QR check-in -> permitted transfer.
Organizer: authenticate -> profile -> create event -> configure tiers, supply, price, currency and transfer/refund rules -> publish -> sales -> staff check-in -> analytics/payout reconciliation.
Gate staff: authorized session -> scan rotating/signed QR -> verify signature, event, ticket status and time window -> atomic redemption -> clear success/denial.

## Lifecycle
DRAFT -> ACTIVE -> SOLD -> CHECKED_IN, with CANCELLED, REFUNDED, TRANSFER_PENDING and TRANSFERRED where allowed. Inventory reservations expire. Payment webhooks are idempotent. Issue only after verified settlement. Redeem once.

## Payments
Solana: USDC preferred; quote expiry; verify finalized transaction, expected cluster, exact mint, destination, amount and reference. Never trust client-supplied status.
Fiat: hosted checkout through provider adapter; verify signed webhooks, idempotency and settlement before issuance. Provider secrets remain server-side.

## Identity
Wallet signature challenge and optional email/social identity backed by an auth provider. Link identities only with explicit proof of wallet control. Minimize personal data.

## Acceptance criteria
- No ticket issued before server-verified payment.
- No duplicate check-in, including concurrent scans.
- Every mutation authenticated, authorized, validated and rate-limited.
- Payment/webhook handling idempotent.
- Demo mode visibly labeled and never confused with production.

# Pass — Product Definition

## Vision
A global event discovery and ticketing platform where one digital pass connects discovery, purchase, ownership, transfer and entry verification. Reduce counterfeit tickets and payment friction while giving organizers control and attendees a portable record of experiences.

## Audiences
- **Attendees:** discover events worldwide, pay with crypto or familiar payment rails, hold and transfer tickets, prove access at entry.
- **Organizers:** publish events, configure ticket tiers and supply, manage transfers, validate entry and inspect attendance.
- **Gate staff:** scan short-lived credentials and redeem a ticket exactly once.

## Decisions
- Global-first; locale-aware dates, currencies and language.
- Payments BOTH: stablecoin/wallet and fiat/card checkout.
- Identity BOTH: wallet-native and optional email identity.
- Visual BOTH: consumer discovery plus utility-first organizer/check-in tools.
- Non-custodial by default; never request seed phrases or store private keys.

## Core journeys
Attendee: discover -> event details -> quantity -> wallet or email sign-in -> checkout -> server-verified payment -> pass library -> rotating QR -> check-in.
Organizer: authenticate -> create event -> configure supply, price and rules -> publish -> monitor sales -> staff check-in.
Gate staff: authorized session -> scan rotating/signed QR -> verify signature, event, ticket status and time window -> atomic redemption -> clear success/denial.

## Ticket lifecycle
PENDING_ORDER -> PAID -> ACTIVE_PASS -> CHECKED_IN. Orders can expire or be cancelled; passes can later support VOID, TRANSFER_PENDING and TRANSFERRED states. Inventory reservations must be released on expiry.

## MVP acceptance criteria
- Events are loaded from PostgreSQL, not hardcoded in the client.
- Wallet ownership is proved by a one-time signed challenge.
- Email identity is verified with an expiring one-time code.
- Paid passes are issued only after server-verified settlement; free passes require an authenticated RSVP and inventory reservation.
- USDC payment is tied to an order reference and checked against the expected mint, amount and treasury.
- Fiat payment is accepted only after a verified provider webhook.
- QR credentials expire quickly and cannot be reused after redemption.
- Concurrent check-in attempts have one winner.
- Organizer publishing and staff check-in require server-side authorization.
- Demo configuration is visibly separate from mainnet/production use.

## Out of scope for this implementation
On-chain ticket asset minting, transfers, refunds, secondary marketplace, loyalty/rewards, camera scanner and advanced organizer analytics. These are explicit next milestones, not implied as completed.

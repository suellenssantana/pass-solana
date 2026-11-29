# Web deployment: Vercel + Neon

This guide deploys the Next.js app and PostgreSQL database. The Anchor program
is a separate Devnet deployment and is not included in this procedure.

## Current release boundary

The web app and Anchor program build in CI, but the program has not been
deployed or exercised on Devnet. Keep `PASS_PROGRAM_ID`,
`NEXT_PUBLIC_PASS_PROGRAM_ID`, and `SOLANA_TREASURY_ADDRESS` unset until a
Devnet deployment has been completed and verified. Do not deploy the program
to Mainnet or accept real payments with this MVP.

## 1. Create the production database

1. Create a Neon project in the region closest to the Vercel project.
2. Keep a separate Neon branch for production data and restrict access to the
   project team.
3. Use Neon’s pooled connection string for the Vercel runtime
   `DATABASE_URL`. Keep the direct connection string for schema migrations.
4. Do not put either connection string in Git, a pull request, or chat.

## 2. Connect Vercel to GitHub

1. Import `suellenssantana/pass-solana` into Vercel and select `main`.
2. Keep the framework preset as Next.js and the project root as `.`.
3. Use Node.js 20 or newer. Keep the standard Next.js build command
   (`npm run build`) and output settings; do not export a static site.
4. Add a production domain and set `APP_URL` to its canonical HTTPS origin,
   with no trailing path.
5. Add the required production environment variables below, then redeploy.

## 3. Configure production environment variables

Set these in Vercel's **Production** environment:

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | Neon pooled PostgreSQL connection string for the production database |
| `APP_URL` | Canonical public HTTPS origin, for example `https://pass.example.com` |
| `SESSION_SECRET` | A new random secret with at least 32 characters |
| `PASS_QR_SECRET` | A different new random secret with at least 32 characters |
| `SOLANA_CLUSTER` | `devnet` |
| `SOLANA_RPC_URL` | `https://api.devnet.solana.com` |
| `NEXT_PUBLIC_SOLANA_RPC_URL` | `https://api.devnet.solana.com` |

Generate the two application secrets independently, for example with
`openssl rand -base64 32`. Store them in Vercel's environment settings or a
password manager. Never reuse local development secrets.

For this web-only deployment, leave the Anchor program ID and treasury
variables unset. Card checkout is also not considered release-ready: Stripe
requires provider credentials and an end-to-end webhook test. Do not add Stripe
keys until that validation has been completed.

## 4. Apply database migrations

Apply committed migrations to the production database before directing users to
the app:

```bash
npm run db:deploy
```

Run this command from a trusted environment with `DATABASE_URL` temporarily set
to the **direct** Neon connection string. Use a secure local environment or
secret manager; do not commit a production `.env` file or print the connection
string in logs. The Vercel runtime should continue using the pooled connection
string.

Do not run `prisma migrate dev` against production. The seed contains curated
third-party event listings and is not required for schema setup. These listings
are for discovery only: they are not affiliated with PASS, do not confer event
admission, and cannot be purchased through PASS. Use the organizer's official
site for ticket availability and valid admission.

## 5. Deploy and smoke-test

After the production environment is configured and migrations have succeeded,
deploy the `main` branch through Vercel. Verify:

- The home page loads over HTTPS.
- `/api/events` returns the database-backed event list when configured, or the
  read-only curated catalog when `DATABASE_URL` is unset.
- `/api/chain/config` reports that chain checkout is not configured while the
  contract variables are unset; this is expected until the Devnet program is
  deployed.
- Wallet sign-in succeeds with a fresh session.
- No real card or on-chain payment is offered as a completed/verified flow.

Check Vercel deployment logs and GitHub Actions before announcing the site.
Promote only after the smoke checks pass. Roll back the Vercel deployment if
the web release fails; database changes should use forward-compatible
migrations rather than destructive rollback.

# Codifykit accounts

A private money book for Codifykit: earnings, expenses, what the company owes each partner, a bank check, and a full change log. Works on phone and desktop, and can be added to the home screen.

Live at `https://accounts.codifykit.workers.dev` (sign-in required).

## How it's protected

1. **Cloudflare Access** sits in front of the whole site. Visitors must enter an email and the one-time code sent to it; only emails on the Access policy get a code.
2. **The Worker re-checks every request**, static files included (`run_worker_first`). It verifies the signed Access token (RS256 against your team's keys, audience and issuer pinned, expiry checked) and refuses any email not in its own `ALLOWED_EMAILS` list. If Access is ever switched off or the secrets go missing, the app refuses everyone.
3. **Writes need a same-origin request with a custom header**, so another site can't submit changes on your behalf.
4. **Strict headers**: CSP with no third-party sources, HSTS, no framing, no referrer, `no-store` on data, `noindex`.
5. **Nothing is ever hard-deleted**: removed entries go to Trash, and every change is written to an append-only activity log with email, time and country.
6. **No business data lives in this repo.** It's public; the data sits only in the Cloudflare D1 database.

## Changing who can sign in

Both places must list the email:

- Cloudflare dashboard → Zero Trust → Access → Applications → **Codifykit accounts** → policy.
- Cloudflare dashboard → Workers & Pages → **accounts** → Settings → Variables and secrets → `ALLOWED_EMAILS` (comma-separated).

## Develop

```bash
npm install
printf 'DEV_EMAIL=you@example.com\n' > .dev.vars   # local-only sign-in bypass, works on localhost only
npm run db:migrate:local
npm run build && npx wrangler dev
```

`npm test` runs the calculation tests. Every push to `main` runs the tests and deploys via GitHub Actions (needs the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repository secrets).

## How the numbers work

Same rules as the original spreadsheet, with money stored in paise so totals never drift:

- **Owed to a partner** = their expenses − repayments to them.
- **Bank should have** = earnings − not received yet − expenses paid from the company bank − repayments.
- **Bank share** = today's bank balance split between partners in proportion to what each is owed.
- **Team roles**: partners pay expenses and are repaid; sales people earn commission on work they bring in.
- **Commission**: each sales person has a default percent, which a client can override. Adding an earning
  with "Brought in by" creates a linked commission entry (amount × percent). Editing the earning updates
  it, deleting the earning moves both to Trash, and restoring brings both back. Commission counts as a
  cost and is owed to the sales person until a repayment is recorded.
- **Clients** hold the company name, owner, contact details and who brought them in. Earnings, money
  still to come and optional expenses link to a client, which feeds "Earnings by client".
- **Month by month** = earnings − expenses per month, with a running total.

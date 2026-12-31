# Journal of Africa in International Discourse (JAID)

Server-rendered Node.js/Express journal site with public journal pages,
PostgreSQL-backed editorial records, private S3-compatible manuscript storage,
email notifications, and acceptance-only Paystack payments.

## Requirements

- Node.js 20 or newer
- A PostgreSQL database
- A private S3-compatible bucket (for example, Cloudflare R2)
- SMTP email credentials
- Paystack test keys for payment testing

## Run locally

```sh
npm ci
cp .env.example .env
# Set DATABASE_URL, SESSION_SECRET, EDITOR_PASSWORD, and service credentials.
npm run migrate
npm run dev
```

Open `http://localhost:3000`. To use the submission flow, configure the
database, private object storage, and SMTP. For test checkout, set matching
Paystack test secret/public keys and `PAYSTACK_MODE=test`. Do not put secrets in
`config/site.json`; keep journal facts and fee amounts in that file, and keep
credentials in environment variables.

Run the tests with `npm test`. Check the dependency audit with `npm audit`.

## Configuration and launch readiness

- `config/site.json` holds the editable NGN 7,000 fee, the optional international
  USD amount, and journal-specific public facts. Unknown facts stay `null` or
  empty and are not rendered as fake details.
- `SETUP-TODO.md` lists the facts, policy decisions, credentials, and external
  services that must be prepared before launch.
- Production startup deliberately refuses to run until HTTPS, persistent
  services, valid test/live Paystack keys, journal contact/publisher facts, and
  policy approvals are configured. The initial config is therefore a safe
  development scaffold, not production credentials.
- Set `policiesRequireApproval` to `false` only after editorial approval.
  Production policy pages show a draft banner while it is `true`.

## Deploy: low-cost managed setup

One practical low-maintenance setup is a small **Render web service**, managed
**Render PostgreSQL**, **Cloudflare R2** for private manuscript objects, and an
SMTP provider with a free or low-volume plan. It avoids relying on an app
container's filesystem for manuscript or database persistence.

**Indicative monthly budget (USD; verify provider pricing and limits before
purchase):**

| Service | Planning estimate |
| --- | ---: |
| Render Starter web service | about $7/month |
| Render entry-level PostgreSQL | about $6/month |
| Cloudflare R2 | $0 within its current free allowance; usage charges above it |
| SMTP | often $0 at low volume, depending on provider limits |
| Domain | commonly about $10–20/year, depending on registrar and TLD |
| Paystack | transaction fees per its merchant terms; no fixed hosting fee assumed |

This is a planning estimate, not a quote. Provider prices, free allowances,
regional availability, taxes, database capacity, backup retention, and email
limits can change. Confirm current terms at the official pages:
[Render pricing](https://render.com/pricing/),
[Cloudflare R2 pricing](https://developers.cloudflare.com/r2/pricing/),
[Neon pricing](https://neon.tech/pricing), and
[Paystack pricing](https://paystack.com/pricing).
Live pricing pages were not reachable from the implementation environment, so
the figures above are indicative and were not verified against a live quote.

### Deployment steps

1. Create the managed PostgreSQL database and private R2 bucket. Disable public
   bucket access. Configure lifecycle/backup and recovery settings appropriate
   for confidential manuscripts.
2. Create the Render Node web service from this repository. Use `npm ci` as the
   build command and `npm start` as the start command; configure `/health` as
   the health-check path. Set `NODE_ENV=production` and `TRUST_PROXY=true`.
3. Set the final HTTPS domain in `config/site.json` as `baseUrl`. Set all
   variables from `.env.example` in the hosting provider's secret environment
   and set `DATABASE_SSL=true` if required by the database provider. Use a strong,
   unique editor password and a random session secret of at least 32 characters.
4. Use **Paystack test keys** with `PAYSTACK_MODE=test`; register
   `https://YOUR-DOMAIN/webhooks/paystack` as the webhook URL. Set the provider's
   webhook signature verification to use the same Paystack secret key.
5. Run `npm run migrate` once against the production database before exposing
   the app. Verify `/health`, private manuscript submission, confirmation
   email, editor-only downloads, test acceptance/payment, signed webhook
   verification, and searchable article PDFs.
6. Complete `SETUP-TODO.md`, approve all policy drafts, set journal facts and
   fee amount, and confirm the production privacy/backup arrangements. Start
   live Paystack mode only after test payments and refund procedures have been
   checked. Restart/redeploy after environment or config changes.
7. Confirm public pages, `/robots.txt`, `/sitemap.xml`, article metadata, and
   every download over HTTPS. Submit the sitemap to search engines after the
   real public domain is live.

Database uploads are held in memory only while a request is processed and are
written to the configured private S3-compatible bucket; they are never stored
on the web host's local filesystem. PostgreSQL holds submission metadata,
editorial decisions, issues, articles, sessions, verified payment state, and
editable public-page/policy content with revision history.

## Main routes

- Public pages: `/`, `/about`, `/editorial-board`, `/current-issue`, `/archive`,
  `/author-guidelines`, `/fees`, `/submit`, and `/contact`
- Policies: `/policies` and the eight policy pages listed there
- Editor dashboard: `/editor/login`
- Protected text editor: `/editor/pages` (database-backed revisions, preview,
  and undo; accepts plain text only)
- Crawlability: `/robots.txt` and `/sitemap.xml`
- Published articles: `/articles/:slug/`, with a searchable PDF at
  `/articles/:slug/article.pdf`

An issue or article only appears publicly after an editor publishes it.
Article records contain plain text; the generated PDF includes selectable text.
Do not enter invented DOI, ISSN, author, affiliation, ORCID, or article details.

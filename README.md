# Folio

A personal subscription manager with reviewable discovery, usage evidence, renewal decisions, and controlled browser execution.

Live: https://folio-subscription-manager.vercel.app

## Run

Requires Node 24. Vercel uses the same pinned runtime.

```sh
npm install
cp .env.example .env
npm run dev
```

Open http://localhost:3000. Production:

```sh
npm run build
npm start
```

Each browser starts in an isolated **Demo** workspace, identified by a random HttpOnly, SameSite=Lax cookie. Start **Personal** before adding or importing your own subscriptions. A private recovery code restores access on another browser; JSON backup preserves the workspace independently of that cookie.

## What it does

- Shows monthly equivalent cost, actual scheduled billing amounts, and subscription composition in a donut chart. Annual costs are normalized only in monthly averages; future renewals are forecasts, never invented transactions.
- Payment calendar is a phone-first month view: remaining or due totals, projected charges on a Monday-first grid, and an Upcoming list. Confirmed totals follow the same verification rules as the rest of Folio.
- Imports card CSVs with header detection, editable mapping, date/sign conventions, conservative merchant recognition, refund/currency reporting, recurring candidates, explicit merges, and charge history. Single charges remain unselected possibilities.
- Parses multiple MIME `.eml` receipts, including multipart, HTML, base64 and quoted-printable. Extracted facts retain source excerpts; unknown fields require review. Limits: 20 receipts, 500 KB each, 2 MB combined. Attachments are not extracted.
- Collects typed usage evidence, quick renewal check-ins, browser-visit aggregates, and optional read-only account-page inspection in Kernel. Evidence drafts persist across server instances and can be edited or deleted.
- Uses one deciding observation for utilization, verdicts and recommendations. Browser visits alone never establish non-use; shared/background value and missing or stale evidence are respected.
- Saves Exa research and source-quoted plan offers. Prices require confirmation and expire after 30 days. Usage evidence stops driving savings decisions after 60 days. Dismissed opportunities stay dismissed until restored.
- Provides renewal decisions, Keep for this billing cycle, a return-visit summary, a revocable private ICS calendar, and separately labeled projected/user-recorded/demo reductions.
- Prepares exact controlled changes for cancellation, downgrade, annual billing and data migration. Approval binds the originating terms, selected offer and effective date; expiry, discard and fresh re-preparation prevent stale replay.
- Executes only against independent hosted test merchants with two flow variants. Kernel operates visible controls. Completion requires a server-side merchant receipt and exact state verification; migrations compare exported/imported document content. A separate explicit step applies a verified result to a Demo ledger.
- Records changes the user performed at their own merchant, including future cancellation dates and scheduled plan terms. Pasted confirmation text supplies an editable suggestion, not proof. Later imported charges after cancellation are flagged.
- Exports/imports versioned JSON, rotates/revokes hashed recovery codes and calendar tokens, and deletes workspace data and related sessions. Restored actions are historical and cannot execute.
- Offers a contextual assistant with bounded conversation history and safe internal subscription links. Chat cannot execute changes.
- Keeps assistant records on each subscription: status, verification, a card display label, sources, cancel path, proof, promos, a history log, and a “Needs your call” flag. Unverified, canceled, ended, and non-subscription rows stay out of confirmed totals.

## Agent sync

An outside assistant can read and upsert one Personal workspace with a bearer key. The key is created in Workspace settings (next to the recovery code), shown once, and stored only as a SHA-256 hash in Convex. Creating a new key revokes the previous one. The hash is bound to that workspace, so a key cannot read or write any other workspace.

The sync API is a Convex HTTP action. Production’s base URL is the deployment’s `https://<name>.convex.site` origin. The Vercel build prints it as `Convex sync endpoint`.

```
GET  $CONVEX_SITE_URL/sync/subscriptions
POST $CONVEX_SITE_URL/sync/subscriptions
```

```sh
curl -s "$CONVEX_SITE_URL/sync/subscriptions" \
  -H "Authorization: Bearer $FOLIO_SYNC_KEY"

curl -s "$CONVEX_SITE_URL/sync/subscriptions" \
  -H "Authorization: Bearer $FOLIO_SYNC_KEY" \
  -H "Content-Type: application/json" \
  -d @subscriptions.json
```

`POST` accepts `mode` `upsert` (default) or `full`, a `subscriptions` array, and an optional `delete` array of `externalId`s. Upsert matches on `externalId` and does not create a second row. `full` marks workspace rows whose `externalId` was absent as removed (`removedAt` is set; the row remains so a later upsert can restore it). `delete` removes those keys. `subscriptions[].removed: true` is the same soft removal. A bad row does not roll back the valid rows. The response lists one result per row.

Missing prices, cycles, and dates stay empty. Folio does not invent them, and those rows stay unverified. A payment label is display text such as `Amex Gold ••1003`. A full card number is rejected. Screenshot proof may be a `url`, an `excerpt`, or `imageBase64` (PNG, JPEG, WEBP, or GIF, under 1.5 MB). Bytes are stored in Convex file storage and the saved row keeps only a `storageId`.

```json
{
  "mode": "upsert",
  "subscriptions": [
    {
      "externalId": "paper",
      "name": "Paper",
      "domain": "app.paper.design",
      "plan": "Team",
      "price": 20,
      "currency": "USD",
      "cycle": "monthly",
      "nextBilling": "2026-12-24",
      "category": "Design",
      "status": "canceled_with_access",
      "endDate": "2026-12-24",
      "resumeDate": "2027-01-15",
      "verification": "verified",
      "verificationNote": "",
      "paymentLabel": "Amex Gold ••1003",
      "sources": [
        {
          "source": "Gmail personal",
          "observedOn": "2026-12-01",
          "checkedAt": "2026-12-17T15:00:00.000Z",
          "note": "Receipt from billing@paper.design"
        },
        {
          "source": "Amex statement",
          "observedOn": "2026-12-02",
          "checkedAt": "2026-12-17T15:04:00.000Z",
          "note": "Posted charge"
        }
      ],
      "cancelPath": "app.paper.design/team/billing → Cancel subscription → Stripe confirm",
      "cancelUrl": "https://app.paper.design/team/billing",
      "proof": [
        {
          "id": "receipt-dec",
          "type": "email",
          "label": "December receipt",
          "date": "2026-12-01",
          "excerpt": "Amount due $0.00 — promo applied"
        },
        {
          "type": "screenshot",
          "label": "Cancel confirmation",
          "date": "2026-12-14",
          "imageBase64": "<base64 PNG, JPEG, WEBP, or GIF>"
        }
      ],
      "promo": {
        "note": "Every.to style example: 2 months free, $0 invoices Oct 24 and Nov 24",
        "endsOn": "2026-11-24",
        "chargedPrice": 0
      },
      "history": [
        {
          "at": "2026-12-14T18:00:00.000Z",
          "note": "Canceled by MJ Dec 14, access until Dec 24"
        }
      ],
      "historyNote": "Optional extra line appended once if that text is not already in history",
      "needsCall": true,
      "needsCallReason": "Confirm whether access should lapse on Dec 24",
      "notes": "Team seat",
      "billingNote": "Annual option not checked"
    }
  ],
  "delete": ["old-external-id"]
}
```

`status` is `active`, `trial`, `paused` (with optional `resumeDate`), `canceled_with_access` (access until `endDate`, no further charges), `ended`, `expired`, `not_subscription`, or the older `cancel_pending`, `cancelled`, and `unconfirmed`. `sources[].source` is `Gmail personal`, `Gmail Berkeley`, `HEY`, `Amex statement`, `X Money`, `Bank` (including Plaid), or `Merchant account`. `proof[].type` is `screenshot`, `email`, or `confirmation_page`. `verification` is `verified` or `unverified`. Omit `price`, `cycle`, or `nextBilling` when they were not observed.

A successful write:

```json
{
  "results": [
    { "externalId": "paper", "ok": true, "action": "updated" },
    { "externalId": "bad", "ok": false, "error": "paymentLabel: Use a display label such as “Amex Gold ••1003”, never a full card number." }
  ]
}
```

`action` is `created`, `updated`, `unchanged`, `removed`, `deleted`, or `absent`. A missing or revoked key returns 401. A body that is not the envelope above returns 400. `GET` returns `{ "subscriptions": [ ...public rows... ] }`, including soft-removed rows (`removedAt` set) and never the image bytes.

Confirmed monthly cost counts verified `active` and `trial` rows with a known price and cycle. Unverified rows with a known price are totaled separately. Paused, canceled, ended, expired, and not-a-subscription rows are excluded. An open promo with no `chargedPrice` is not counted as the list price. The Next 30 days list uses the stored next charge date (and the known cadence when that date is already past). It leaves out canceled, ended, expired, and not-a-subscription rows. Unknown dates stay empty.

The Personal workspace screen still reads and edits through the existing app. When Convex is configured, opening the workspace merges synced rows in by `externalId`. Cookie sessions, recovery codes, the calendar, imports, and the rest of the Neon workspace stay where they are. Minting and revoking the key stays on the app because that screen is already signed in with the workspace cookie; the key material and the synced records live in Convex.

## Integrations and data flow

| Configuration | Purpose |
| --- | --- |
| `DATABASE_URL` | Neon Postgres: workspaces, short-lived sessions, access-token hashes and shared rate limits |
| `NEON_AI_GATEWAY_BASE_URL` | Gateway URL; `/v1` is appended if absent |
| `NEON_AI_GATEWAY_TOKEN` | Gateway credential; `OPENAI_API_KEY` is a supported fallback variable |
| `AI_MODEL` | Gateway model ID; defaults to `gpt-5-mini` |
| `KERNEL_API_KEY` | Cloud browsers for read-only personal inspection and controlled merchant execution |
| `EXA_API_KEY` | On-demand pricing and alternative research |
| `PUBLIC_APP_URL` | Public origin for controlled merchants and calendar links; Vercel production URL is the fallback |
| `COOKIE_SECURE` | Set `true` on HTTPS deployments |
| `CONVEX_DEPLOY_KEY` | Production Convex deploy key. When set, the Vercel build deploys Convex. Previews and local builds omit it and still succeed |
| `CONVEX_BRIDGE_SECRET` | Shared secret so Folio can mint, revoke, and read sync data. Set it on Vercel; the production build copies it into Convex. Not the agent key |
| `CONVEX_URL`, `CONVEX_SITE_URL` | Optional. The production build derives both from the Convex deploy and writes them for the API function |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Optional Gmail read-only OAuth |
| `GOOGLE_REDIRECT_URI` | Exact registered Gmail OAuth callback |

Credentials remain server-side. Folio uses only the configured Neon Gateway, with schema validation for structured model results. Invalid extraction fails without saving partial results. When pricing excerpts cannot substantiate an offer, research can return a clearly labeled source-only comparison with no prices; ungrounded offers are discarded. Integration badges show configuration, not provider health.

Neon stores subscription records, evidence, research, outcomes and action history. Convex stores sync-key hashes, agent-synced subscription rows, and private proof files. The Gateway receives the relevant receipt/page text, research sources or bounded assistant context. Exa receives the service and plan search query. Kernel hosts the browser you open; personal inspection saves only reviewed evidence, never screenshots. Controlled merchant runs may retain a synthetic confirmation screenshot. Backups omit recovery codes, calendar tokens, sync keys, browser URLs and merchant capabilities. Calendar feeds contain subscription names, amounts and dates only, and they omit unverified, canceled, ended, and non-subscription rows.

Without `DATABASE_URL`, local development uses file-backed workspaces and in-memory temporary sessions/tokens. Neon is required on Vercel. Gmail stays unavailable unless both OAuth credentials are configured; receipt uploads work independently. The browser companion extension exports local aggregates for chosen service domains, not browsing history or past time-spent estimates.

## Vercel

The Vite frontend is served from the CDN. `api/index.ts` exports the Express API, with a 300-second function limit in `vercel.json`. Merging to `main` deploys production. The build command is `npx tsx scripts/vercel-build.ts`: with `CONVEX_DEPLOY_KEY` it deploys Convex and then builds the app; without that key the app build still succeeds.

Secrets, local data, test artifacts and skill directories are excluded from deployment. The temporary tunnel's `PREVIEW_ACCESS_TOKEN` is not part of production. For Gmail, enable the Gmail API, configure a consent screen/test user, and register `https://YOUR_DOMAIN/api/gmail/callback`; the scope is `gmail.readonly`.

## Demo walkthrough

1. Review monthly cost, upcoming payments and the composition donut in Demo.
2. Open Adobe Creative Cloud and inspect the deciding sample evidence. Review an exact cancellation at the end of its billing period.
3. Approve the controlled change and watch activity. Completion must match independently stored merchant state.
4. Apply the verified result to the Demo ledger; a future end date remains pending until that date.
5. Try Notion migration. Synthetic documents must be exported, imported and compared before success.
6. Switch to Personal, import a statement or receipt, review candidates, and add a renewal check-in. Confirm real offer terms before counting a lower-plan price.
7. Record an independently completed personal change; create a backup/recovery code or subscribe to the private calendar.

## Checks

```sh
npm run check
npm test
npm run build
# With the local server running:
npm run test:integration
npm run test:ownership
# With DATABASE_URL configured:
npm run test:persistence
# Explicit live Gateway + Exa smoke test; synthetic data, disposable workspace:
npm run test:ai:live
# Real Kernel browsers, eight synthetic merchant cases against the public deployment:
MERCHANT_CONCURRENCY=2 npm run test:merchant:live
```

Set `TEST_BASE_URL` to check a hosted deployment. Unit tests cover billing boundaries, evidence decisions, import/source validation, lifecycle, backups and calendar privacy. Integration tests use disposable workspaces and test persistence, isolation, recovery, revocation and deletion. See [the agreed roadmap](docs/roadmap.md) and [review records](docs/reviews) for acceptance requirements and reviewer agreement.

## Limits

All automated merchant writes are **controlled tests**, not real account cancellations or migrations. Illustrative prices never represent verified merchant offers. Personal recorded reductions are user-attested and may be projected; they are not bank-verified realized savings.

There is no bank connector, identity-provider login, background crawling, email/push reminder, additional currency/cadence support, or Chrome Store publication. Account inspection requires the user to sign in and navigate to their usage page. Browser-only evidence misses mobile, offline, shared and background value.

On Vercel, approved jobs continue via `waitUntil`. This is not a durable job queue: interrupted jobs require a newly prepared proposal and approval. Private recovery codes and calendar links grant access to their respective data; rotate or revoke them if shared. Generic ICS output is tested locally; Google/Apple Calendar import is not claimed without a separate check.

## Stack

React, TypeScript, Vite, Express, Neon Postgres, Convex, Mastra, Neon AI Gateway, Kernel, Exa, Assistant UI and Lucide. The established green design, bundled real company logos and composition donut are preserved. The earlier Impeccable report is in [docs/impeccable-audit.md](docs/impeccable-audit.md).

### Convex on Vercel

Merging to `main` deploys Folio and Convex together. No local CLI is required.

Set these two variables on the Vercel project, for Production:

| Variable | Value |
| --- | --- |
| `CONVEX_DEPLOY_KEY` | Production deploy key from the Convex dashboard |
| `CONVEX_BRIDGE_SECRET` | A long random string, at least 16 characters |

The production build runs `npx convex deploy`, copies `CONVEX_BRIDGE_SECRET` into that Convex deployment, and writes `CONVEX_URL` and `CONVEX_SITE_URL` for the API function. Preview and local builds do not have the deploy key, so they skip Convex and still succeed. Do not commit either secret. The bridge secret is not the agent sync key, and the build does not print it.

After that deploy, open Folio, start Personal, and in Workspace choose **Create sync key**. Copy it once into the assistant’s secret store. The assistant calls the sync endpoint printed in the Vercel build log.

# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The owner of a Folio workspace, usually on a phone, checking which subscriptions charge this month and what is still due. [Inferred from the repository README and the calendar request; no separate interview was possible in this run.]

## Product Purpose

Folio is a personal subscription manager. It keeps a reviewable list of subscriptions, shows what they cost, and helps the owner decide what to keep. Success is a truthful picture of charges: confirmed amounts stay separate from unverified or incomplete rows. [Inferred from README.]

## Positioning

Folio records evidence, verification, and lifecycle state instead of treating every named service as a confirmed bill. Totals omit canceled, expired, and non-subscription rows, and they do not invent a missing price or date. [Inferred from README and shared/ledger.ts.]

## Operating Context

The owner opens Folio in a browser, often on a phone. Demo workspaces use sample subscriptions. Personal workspaces use cookie sessions, recovery codes, imports, and optional assistant sync. The payment calendar is an existing workspace screen. [Inferred from README and src/App.tsx.]

## Capabilities and Constraints

- Cookie sessions and existing workspace auth stay in place.
- Confirmed totals follow shared/ledger.ts: verified active and trial rows with a known price and cycle.
- Unverified rows, missing prices, and missing dates stay visible without being counted as confirmed.
- A passed date is not proof of payment. Payment evidence lives on recorded charges.
- Mixed currencies are already filtered in the workspace UI.
- New backend work would use Convex; this calendar screen reads the existing workspace payload.

## Brand Commitments

The product name is Folio. Existing company logos in `public/logos` are the source for service marks. The requested calendar screen follows the attached spiral-calendar reference: white ground, large remaining total, Monday-first month grid, page flip, and an Upcoming list. [Pinned by the request.]

## Evidence on Hand

Demo workspace seeds in `shared/domain.ts`. Bundled logos in `public/logos`. No real personal subscription data belongs in fixtures, tests, or screenshots.

## Product Principles

- Show only what the workspace data supports.
- Keep confirmed charges separate from rows that still need review.
- Make the current month’s remaining charges readable at a glance on a phone.
- Prefer the existing Folio logos and auth over a separate app.

## Accessibility & Inclusion

Keyboard access, screen-reader names, and `prefers-reduced-motion` are required for the calendar screen. [Pinned by the request.]

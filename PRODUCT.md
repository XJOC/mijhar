# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Two audiences, equal weight (confirmed by the owner):

- **Analysts and developers** write read-only SQL, build dashboards from SQL cards, and browse raw tables in the explorer, jumping across foreign keys.
- **Managers and decision makers** open finished dashboards to follow numbers, change filters, and share links. They do not write SQL.

Both use it on office desktops and on phones in equal measure (confirmed), so the phone is a first-class target, not a fallback.

## Product Purpose

Mijhar (مِجهَر, "microscope") turns an organization's own MySQL or MariaDB database into read-only dashboards and a browsable table explorer. Success: a team that used Metabase moves to Mijhar and runs its daily numbers from it within weeks, on its own server.

## Positioning

- One executable per organization, on the organization's own server: no SaaS, no multi-tenancy.
- Under 50 MB of memory after load, so it runs on small servers next to the database.
- Arabic and right-to-left first; English follows.
- SQL is the query language: a small builder (version 2) writes SQL for people who do not know it, and that SQL passes the same guard and limits. No other query language.
- A migration tool imports existing Metabase dashboards.

## Operating Context

- Each organization runs its own instance and signs in through OIDC (Google by default); an admin adds users by email first.
- Projects are collections: a project is a root folder, folders nest inside it, and folders hold dashboards. Databases are independent of projects: each card picks the database it reads, so one board can read several.
- Filter values live in the URL, so a dashboard link carries its exact view when shared.
- Every card shows when its query last ran, with refresh and CSV export.

## Capabilities and Constraints

- Card types: KPI (one value, or current versus previous with change), line, bar, area, pie, table. Cards sit on a 4-column grid with a position and width.
- Table explorer: browse, sort, search a column, follow foreign keys (FK jump) with a back button, export CSV.
- Roles: each person has exactly one role, and every permission is in it. The admin role is ready-made, may do everything and is never changed; an admin writes the others. A role grants folders, to view or to build in (a grant covers everything under it), and sets access independently per database. The middle level permits browsing and, on MySQL and MariaDB, visual questions. The highest also permits handwritten SQL. Authoring requires build access to a folder. Whoever builds also manages the folders under the one granted. Running the cards of a dashboard needs no database grant.
- Read-only always: no writes to the connected databases.
- Frontend: React, TypeScript strict, Tailwind with logical properties only (start/end, never left/right), Chart.js on canvas, CodeMirror 6 for SQL (always left-to-right), TanStack Table and Virtual.
- Every visible string comes from the i18n file (`ar.json` now, `en.json` later).
- Every screen and card handles four states: loading (skeleton), empty, error with retry, and data.
- Undecided: PostgreSQL and SQLite support, GA4 and Clarity sync, scheduled reports, drag-to-arrange cards (all after v1).

## Brand Commitments

- White-label: an organization can replace the name, logo, and accent color; nothing in the identity is fixed for them. A small "بواسطة مجهر" (powered by Mijhar) credit stays visible.
- Planned runtime settings after v1: product name, logo, accent color, and a chart-colour mode: "follow the brand colour" or "fixed palette". The server refuses an accent whose contrast is too low. Individual chart colours are never client-editable.
- Amounts can be shown with the official Saudi riyal symbol, per card, by the card's owner (off by default). Numbers always carry thousands separators, except identifier columns.
- The default identity ships under the name مِجهَر.

## Evidence on Hand

- No customers, testimonials, or published benchmarks yet. The first real deployment is the team's own databases.
- Demonstration data must be labeled as sample data; never present it as a real organization's numbers.

## Product Principles

1. The number comes first: every screen exists to put a trustworthy figure or row in front of someone quickly.
2. Shareable by default: what one person sees, a link reproduces for another.
3. Respect the host: small memory, read-only access, no external services required.
4. Arabic is the native language of the interface, not a translation.
5. The client's brand can replace ours without breaking contrast or legibility.

## Accessibility & Inclusion

- Right-to-left layout with logical properties; numbers, identifiers, and dates use tabular figures.
- WCAG AA contrast for text and controls, including any client-chosen accent.
- Keyboard reachable controls with visible focus.

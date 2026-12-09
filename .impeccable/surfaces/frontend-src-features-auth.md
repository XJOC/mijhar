---
version: 1
slug: "frontend-src-features-auth"
primary_target: "frontend/src/features/auth"
related_targets: []
---

# Surface brief: first-run setup and password sign-in

Scope: three small surfaces every installer meets: the first-run setup page, the sign-in page (password form, OIDC button when configured, wrong password, too many attempts, server busy), and setting a password from the users screen. Desktop (1440) and phone (390), both themes, Arabic and English. Mode: Operate. Setup and sign-in are outside the shell (no top bar); the users screen lives in the console world.
Audience: the person who installs Mijhar and becomes its first admin (once), then every user who signs in daily, often on a phone, often by password manager.
Task: setup: name, email, password, become admin, land signed in. Sign-in: email and password, or the organization account. Admin: give a user a password and know what happens to their sessions.
Constraints: PRODUCT.md (RTL first, AA contrast, four states, "بواسطة مجهر" credit always visible). Contract: PROJECT_PLAN.md section 8, 2.21 (password 10 to 128 characters, 401 invalid_credentials identical for every cause, 429 too_many_attempts after 5 failures in 15 minutes, 503 server_busy, setup answers 404 once a user exists). Identity: the card shows the saved logo and name as in identity-comp.

## Direction contract

THESIS: One quiet card on the graphite ground, the same card for setup and sign-in so the second visit feels like the first with fewer fields. Errors speak in one place, above the button, in plain words, and never reveal which half of the credentials was wrong. It refuses the marketing split-screen and the toast that vanishes before it is read.

OWN-WORLD: The console unchanged: 1px seams, no shadows, Alyamama with Plex Latin, JetBrains Mono for the email and the countdown. A 400px panel card centred on the bg, brand lockup at headline size, credit under the card. The users dialog is the same panel on a dimmed ground; on the phone it is a bottom sheet.

STORY: Setup: the installer sees one sentence saying this account will be the admin, types name, email, a password (shown or hidden, with a live length count), and arrives signed in. Sign-in: email, password, enter; with OIDC configured a second, quieter button sits under a divider. Wrong password keeps the email, clears the password, and says one generic sentence. Too many attempts disables the button and says when to retry. Admin: a "تعيين كلمة مرور" action on the row, a dialog that says what happens to the user's devices, and a success line on the row.

FIRST VIEWPORT: Setup or sign-in: the card centred, brand lockup, headline, fields, the one primary button, the credit. Users: top bar, admin sidebar, the users table with a new "كلمة المرور" status column and the action beside تعطيل.

FORM: grounded structure 1 of 7 (single centred card), seed: none (pinned: the track brief says the design decides the layout, no roll was run)

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review and a ship verdict.

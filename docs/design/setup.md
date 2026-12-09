# First-run setup and password sign-in: proposed rules and API needs

Status: a proposal from the design-setup track, not a decision. The reference page is `docs/design/setup-comp.html` (params: `surface=setup|login|users`, `state`, `theme`, `lang=en`, `clean`). The design conversation moves the rules below into `DESIGN.md`; the manager moves the API needs into `PROJECT_PLAN.md`.

## Layout decision

One centred card for both setup and sign-in, so a second visit looks like the first with fewer fields. No split screen, no illustration. The users-screen password action is a dialog (a bottom sheet on the phone), because setting a password ends the user's sessions and the admin must read that before confirming.

## Proposed DESIGN.md changes

### Components: Auth card (new section; replaces the Login page entry added by identity)

- **Card:** 400px wide (full width minus 12px margins on the phone), panel fill, 1px seam, 6px radius, 28px padding (20px on the phone). It sits centred on the bg; the "بواسطة مجهر" credit is 13px muted under it, always visible.
- **Lockup:** the brand at the top of the card, 22px, followed by the page headline (22px, 600) and one muted 14px sentence. A saved wide logo stands alone at 48px tall (the comp's sample is 200px wide; the cap is 240px).
- **Fields:** 40px inputs, label above, hint or error line below. Email and password inputs are LTR (the email in JetBrains Mono) in both languages. The password field carries a 32px show/hide toggle at its physical right (the wrapper is LTR), an `aria-label` that names the action, and `aria-pressed`. Autocomplete attributes are mandatory so password managers work: `username` on the email, `new-password` on setup and the admin dialog, `current-password` on sign-in. The show/hide toggle is one pattern: a constant `aria-label` ("Show password") with `aria-pressed` carrying the state; the label never flips. A revealed password uses JetBrains Mono. A field's hint and error sit inside its field group at 6px. On blur only the hint node updates; a re-render would drop the focus the user just moved to (a click on the button, Shift+Tab). Placeholders use `muted` (never the browser default, which fails AA).
- **One primary button** per card, full width, 40px. While sending it keeps its place, reads "<verb>…", and takes `aria-disabled` and `aria-busy`.
- **Divider and OIDC button:** when OIDC is configured, a divider with "أو" and a secondary full-width button sit under the form. The password form is always shown, because the contract keeps password sign-in always available.
- **Errors speak once:** a single alert block above the button (coral icon, bold sentence, one plain follow-up line), `role="alert"`. Field-level errors (short password, bad email, blank name) sit under their field with the same icon and colour, and never replace the live length count.

### Named Rules

**The Same-Answer Rule.** A wrong email, a disabled account, an account without a password, and a wrong password all show one sentence and mark no single field. The page never hints which half was wrong, mirroring the server's identical 401.

**The Lock-Only-the-Button Rule.** Too many attempts disables the primary button only. Email, password, and the OIDC button stay usable, because the lock is per email and the user may have mistyped it. The alert says when to retry with a mm:ss countdown in JetBrains Mono. The countdown is `aria-hidden`, with the whole minutes written for screen readers once, so the live region does not re-announce every second. Enter in a field does nothing while locked. At zero the button re-enables and the typed email stays.

**The Password-Length Rule.** The hint "10 to 128 characters" and a mono `n/128` counter stay visible beside any length error. Length counts characters, as the server does. No strength meter, no composition rules.

**The Session-Consequence Rule.** Any action that ends sessions says so in the dialog before the button: for another user "signed out of every device, signs in with the new password"; for the admin's own account "signed out of your other devices, this session stays". The row then shows a green check line with the same fact.

### Components: Users screen additions

- A **كلمة المرور** column between الحالة and إجراءات: a dot and a word ("معيّنة" with the up dot, "غير معيّنة" with the muted dot), never colour alone.
- Row action "تعيين كلمة مرور" (or "تغيير كلمة المرور" when one exists) is a secondary 30px button, in the same wrapping row as "تعطيل". "تعطيل" takes the dashed coral Danger style, set apart by 6px. The admin may set their own password; only the self-lock on role and disabling remains.
- **Dialog:** a real `<form>` (Enter saves), a focus trap, Esc and "إلغاء" close it, and focus returns to the row button that opened it. 440px panel on a `brightness(.5)` scrim, Esc and "إلغاء" close it. Title, the user's name and email (mono), the password field with a quiet "توليد كلمة" action in the label row, the length hint, the session line, then "حفظ كلمة المرور" (primary) and "إلغاء". A generated password (20 characters, unambiguous alphabet, grouped by hyphens, made with `crypto.getRandomValues`) is shown in the field unmasked with "copy it now, it is not shown again" (the field text is selectable; a copy button is left to the build). On the phone the dialog is a bottom sheet with full-width 44px buttons, the primary at the bottom within thumb reach and "إلغاء" above it.
- Phone: table rows become two-column cards with labelled cells. The sidebar (and its credit) hides in the drawer, so the "بواسطة مجهر" credit repeats at the foot of the page. The bottom sheet's top radius is 10px.
- The OIDC button is fixed by page configuration (`oidc` in `/auth/methods`), never by state; the review bar has a separate OIDC switch.
- The lock text counts minutes with proper plurals: Arabic "دقيقة", "دقيقتان", "3 دقائق" to "10 دقائق", "11 دقيقة"; English "1 minute", "n minutes". The setup submit ignores a second press while sending.

### States (every surface)

| Surface | Loading | Error with retry | Success |
|---|---|---|---|
| Setup | skeleton card while `/auth/methods` loads | "could not reach the server" and a retry button | check, "admin account created", one next-step line, then the redirect |
| Setup, already done (404) | | card "setup is already done" with a link to sign-in | |
| Sign-in | skeleton card | same load error and retry; `server_busy` relabels the button "أعد المحاولة" | check line, then the redirect |
| Admin dialog | button "جارٍ الحفظ…" | busy or failure alert in the dialog, button reads "إعادة المحاولة" | row check line |
| Users list | four skeleton rows | alert with retry | table |

## API needs beyond the contract (PROJECT_PLAN.md 2.21)

1. **`Retry-After` on `429 too_many_attempts`.** The design shows a live countdown to the end of the 15-minute window. Needed: the `Retry-After` header in seconds (the error body shape stays). Without it the page can only say "try again in 15 minutes" and cannot count down. The counter already knows the first-failure time.
2. **Error codes for the setup form.** `password_too_short` is in the contract. The page also needs to tell apart a bad email and a blank name from the over-long password: `422 invalid_input` for all three is not enough to place the message. Proposal: reuse `invalid_input` and add a `field` string (`email`, `name`, `password`) to the error body, or validate email and name on the client only and let the server stay the backstop.
3. **`503 server_busy` on `POST /admin/users/:id/password` and `POST /auth/setup`**, not only on sign-in, since the hash semaphore is shared. The dialog and setup form handle it with the same retry wording.
4. **Translations:** the frontend needs `errors.invalid_credentials`, `errors.too_many_attempts`, `errors.server_busy`, `errors.password_too_short` in both `ar.json` and `en.json`. Suggested text: "البريد أو كلمة المرور غير صحيحة", "محاولات كثيرة، جرّب بعد قليل", "الخادم مشغول بطلبات دخول أخرى، أعد المحاولة بعد لحظات", "كلمة المرور أقصر من 10 أحرف".
5. **No confirm-password field:** the show toggle replaces it. No API impact.

## Open questions

- Should the sign-in page hide the password form when OIDC is configured and no user has a password? The contract says the form is always available, so the comp always shows it.
- Field borders (`seam` on `bg`) measure about 1.2:1 against the card, under the 3:1 non-text floor. This is the console-wide convention; if it changes, it changes everywhere.
- Language choice on the signed-out pages follows the browser (`languages.ts`); the comp has no switcher there.

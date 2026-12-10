# Identity settings: proposed rules and API needs

Status: a proposal from the design-identity track, not a decision. The approved reference page is `docs/design/identity-comp.html`. The design conversation moves the rules below into `DESIGN.md`; the manager moves the API and database needs into `PROJECT_PLAN.md`.

Owner decisions this proposal rests on:
- Two logo slots: the main logo and an optional dark-theme variant.
- A brand colour that fails in one theme has its lightness moved in that theme only. Only a near-grey colour is refused.
- A square logo sits beside the product name; a wide logo, which carries the name, stands alone.
- One brand colour for the interface, plus an optional second colour used only by charts that follow the brand.
- The screen is a vertical stepper beside a live preview of both themes.

## Proposed DESIGN.md changes

### Colors

Replace the last two sentences of **On-Accent** ("When a client accent arrives ... with its on-accent colour.") with a pointer to the rule below, and add it under the Colors section's Named Rules.

**The Per-Theme Lightness Rule.** A client types its brand colour once. For each theme the colour keeps its OKLCH hue and chroma and moves only its lightness, toward contrast (lighter on the dark grounds, darker on the light ones), in steps of 0.004, until it passes. A colour that already passes is used exactly as typed. A result outside sRGB loses chroma, never hue. Each theme gets three tokens:
- **Fill** (`accent`): at least 3:1 against the theme's worst ground (dark: panel-2 `#1c2026`; light: bg `#f3f4f6`) and at least 4.5:1 with its on-accent.
- **On-accent** (`on-accent`): white or `#0b0d10`, whichever gives the fill the higher contrast. This replaces the 0.18 luminance threshold: between a relative luminance of about 0.183 and 0.193 neither colour reaches 4.5:1, and moving the lightness takes the fill out of that band.
- **Text** (`accent-text`): the fill, moved further if needed until it gives at least 4.5:1 against the same worst ground.

The only refusal is a colour whose OKLCH chroma is below 0.04, because selection and links would no longer stand apart from text. The default identity keeps its hand-tuned tokens; the derivation runs only on a client colour.

Worked example from the comp, brand `#2747A8`: the dark theme moves it to `#4064C8` (3.0:1) with text `#5A82E9` (4.5:1) and white on-accent (5.4:1); the light theme uses it as typed (7.5:1, white on-accent 8.2:1).

### Chart Palette

Replace "after v1 a client may choose whether single-series charts follow its brand accent or the fixed palette" with:

**Chart colour modes.** The identity settings choose one of two modes.
- **Follow the brand** (default): a single series and series 1 take the derived fill. Series 2 takes the client's second colour, derived with the 3:1 fill test only because it carries no text. Without a second colour, series 2 takes the first fixed slot from slot 2 onward whose OKLab distance from every brand colour is at least 0.10. Series 3 to 5 come from the fixed palette in order, skipping any slot within 0.10 of a brand colour.
- **Fixed:** every chart uses the Chart Palette from slot 1, single-series charts and bar lists included, whatever the brand.

In both modes the comparison series stays prev, and a sixth series and beyond fold into "أخرى".

A second colour is refused when its chroma is below 0.04, because it would merge with the prev grey. It is also refused when, in either theme, its OKLab distance from the derived primary is below 0.10, or below 0.06 under protanopia or deuteranopia simulation (Viénot 1999 matrices).

### Navigation

Add to **Top bar**: with a client identity, the brand mark is the saved logo, 28px tall. A square logo (aspect ratio 1.5 or less) is followed by the product name; a wide logo (above 1.5) stands alone, up to 180px wide. The magnifier glyph belongs to the default identity only. The browser tab title is the product name.

Add a **Login page** entry: the card shows the logo and the product name at headline size (a square logo is 40px; a wide logo is 48px tall, up to 240px wide, without the name), the primary "الدخول" button at full width, and the "بواسطة مجهر" credit under the card.

Add a **Tab icon** entry: the square logo, or for a wide logo or no logo, the first letter of the product name on the accent fill in on-accent.

### Components: Identity settings (new section)

The owner approved this screen in `docs/design/identity-comp.html`. It is a stepper beside a live preview, not a long form.

- **Header:** the headline الهوية and a muted description, with no label above the headline (the settings menu beside it already names الإعدادات). The route is `/settings/identity`, in the group عام (`navigation.md`). At inline-end: the status note, "إلغاء", and "حفظ الهوية".
- **Step column:** 400px on the panel at inline-start, 360px at 1240px and below. It holds four steps as a vertical stepper. Any step opens directly, one at a time; it is not a locked wizard.
  - *Step header:* a 24px numbered circle, the step title (14px, 600), and a muted 12px summary of the current value. At inline-end sit an unsaved marker (a warn dot and "لم يُحفظ") and a chevron.
  - *Circle:* a strong-seam ring with the step number by default; a drawn ink-2 check once the step holds a set, valid value; the accent fill with an on-accent number while open; a coral ring and coral summary while the step holds a refused value.
  - *Step end:* each open step ends with a secondary "التالي: <next step>" button.
- **The four steps:**
  1. *اسم المنتج:* one input, 40 characters at most, with a mono counter at inline-end.
  2. *الشعار:* the main slot and the dark-variant slot, a shape line, a tab-icon line, and the file rules.
  3. *لون العلامة:* a 36px swatch that opens the native picker, a hex input in mono LTR, a verdict line, and the derived-token table: rows fill, text, and on-accent; columns dark and light; each cell shows a swatch, the hex, the ratio, and a "معدّل" tag when the lightness moved.
  4. *ألوان الرسوم:* two radio tiles, "تتبع لون العلامة" and "ثابتة", each with a drawn two-series example in the page's current theme. The selected tile takes the accent wash and an inset accent ring. While following, the optional second-colour field appears with its own verdict line and a "إزالة" action.
- **Logo slot:**
  - A 72px-tall row with a dashed strong-seam border when empty and a solid seam border when filled. While a file is dragged over it, the border turns to the accent and the slot takes the accent wash.
  - A 72 by 52px thumbnail on the ground of the theme the slot serves: white for the main logo, graphite for the dark variant.
  - The file name in mono LTR, the pixel size and file size, and quiet "استبدال" and "حذف" buttons. Deleting the main logo also deletes the dark variant.
- **Logo files:**
  - SVG, PNG, or WebP with a transparent background, 512 KB at most. A PNG or WebP must be at least 112px tall, twice the largest display height.
  - A rejected file keeps the slot's previous logo. The slot's border turns coral, and a full-width coral line under the slot says why: "الصيغة غير مدعومة. ارفع SVG أو PNG أو WebP." or "الملف 1,840 كيلوبايت، والحد 512." or "ارتفاع الصورة 40 بكسل، والمطلوب 112 على الأقل."
- **Dark-logo warning:** when only the main logo exists and its opaque pixels average below 3:1 against the dark ground, an amber line with a warning glyph asks for a dark variant. The dark preview's caption repeats it.
- **Colour verdicts:**
  - Passes in both themes: "يصلح كما هو في الوضعين."
  - Moved in one theme: names that theme and the direction, for example "لا يُقرأ كما هو في الوضع الداكن، فاستعملنا درجة أفتح منه هناك. الوضع الفاتح يأخذه كما كتبته."
  - Refused grey or a malformed hex: coral, with the cause.
  - While the colour is refused, the preview falls back to Mijhar's colour, and the captions say so.
- **Preview stage:** fills the rest of the width.
  - *Toolbar:* the muted note "معاينة، لا يراها أحد قبل الحفظ" at start, then two segmented controls: لوحة or صفحة الدخول, and الوضعان, داكن, or فاتح.
  - *Frames:* one per theme, side by side above 1240px and stacked below. Each frame re-declares the console tokens for its theme with the derived accent, inside a 1px strong-seam border and a 6px radius.
  - *Board view:* a browser-tab strip (tab icon and product name), the 48px top bar at real size, the board title with its tag, and a sample board: two KPIs (with up and down deltas that keep the state colours; no card is selected, because the board has no selected state, PROJECT_PLAN 2.12), a two-series line chart, and a single-series bar list. Below the board, past a seam, sits a sample strip: the muted caption "عيّنة الزر والرابط", the primary "حفظ البطاقة", and the link "نسخ الرابط مع الفلاتر". It samples the button and link styles in the brand colour, because the board itself draws no primary button (PROJECT_PLAN 2.12 removed the inspector that held one). Then a foot with "البيانات المعروضة تجريبية" and the credit. The board title carries the "بيانات تجريبية" tag.
  - *Login view:* the login page as described under Navigation.
  - *Caption:* above each frame, it names the theme and says when the colour was moved there.
- **One primary:**
  - "حفظ الهوية" is primary only when there are unsaved changes and no step holds a refused value. While a step does, save is disabled and the note names the cause in coral ("صحّح لون العلامة قبل الحفظ").
  - While saving, the button reads "جارٍ الحفظ".
  - After saving, the note reads "حُفظت. يراها كل مستخدم عند فتح صفحته التالية", and the console's own top bar, tab title, and accent switch to the saved identity. This hand-off is the screen's one authored motion: the new brand mark rises 4px out of a 3px blur over 360ms, and accent fills cross-fade over 240ms.
- **Save failure:** a strip under the header on a 8% coral mix of the ground. It holds the cause ("تعذّر حفظ الهوية، ولم يتغير شيء عند المستخدمين.") and "إعادة المحاولة". It shows no machine code (`DESIGN.md`, the Editor-Only SQL Rule).
- **Reset:** a secondary "استعادة هوية مِجهَر" in a foot that sticks to the bottom of the step column, beside a muted line saying that nothing changes until saved. It loads Mijhar's name, logo, and colour into the draft, and it is disabled when the draft is already the default. No confirmation is needed, because nothing is lost until the admin saves.
- **Loading:** skeleton circles and bars in the column and two skeleton frames. A load error shows the cause in one Arabic sentence and a retry in the work area, with no code.
- **Phone (760px and below):**
  - The steps fill the width.
  - A fixed bottom bar holds the note on its own line, then "معاينة", "إلغاء", and "حفظ الهوية" (40px tall).
  - "معاينة" opens the preview as the bottom sheet (82vh, a grab handle, the scrim). With الوضعان, the two frames sit side by side in a horizontal scroll-snap row, one frame per screen width, under the hint "اسحب أفقياً لترى الوضع الآخر."; داكن or فاتح shows one frame.
- **The credit** "بواسطة مجهر" is never editable and appears in the context column's foot, the preview foot, and the login page.

## API and database needs (proposal)

- **Storage (SQLite, one row):**
  - `product_name` TEXT, 1 to 40 characters after trimming.
  - `primary_color` TEXT, `#RRGGBB` or null for the default.
  - `chart_mode` TEXT, `follow` or `fixed`, default `follow`.
  - `second_color` TEXT, nullable.
  - Each logo: bytes, MIME type, width, height, and a content hash for cache busting. The dark logo is nullable.
  - `updated_at` and `updated_by`.
- **One derivation in Rust:** the server computes and stores the six derived tokens on save and refuses grey or too-close colours. The client runs the same maths for the live preview. Both test suites share one table of test vectors (hex in, tokens out), so the two cannot drift.
- **Endpoints:**
  - `GET /api/identity`, public, because the login page needs it before sign-in. It returns the name, the colours, the chart mode, the derived tokens for both themes, and each logo's URL, size, and wide flag.
  - `PUT /api/identity`, admin only. It takes the name, the colours, and the chart mode, and returns the derived tokens or an error code.
  - `PUT` and `DELETE /api/identity/logo/{light|dark}`, admin only. The server checks the type by magic bytes, the size (512 KB at most), and the height (112px at least for PNG and WebP).
  - `GET /api/identity/logo/{light|dark}?v=<hash>`, served with a long cache lifetime.
  - Reset is a `PUT` with the default values plus deleting both logos.
- **First paint:** the server writes the derived tokens as CSS variables, the `<title>`, and the favicon link into `index.html` when it serves it, so a client identity never flashes Mijhar's cyan first.
- **SVG safety:** logos render only through `<img>`, never inline, and SVG responses carry `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox`. The server also refuses SVGs with scripts, event attributes, outside links or styles, animated links and non-SVG markup; Inkscape files need a Plain SVG export.
- **Memory:** logos are read from SQLite per request behind HTTP caching; no in-memory copy is kept.
- **Error codes** (each needs `errors.<code>` in `ar.json`):
  - `identity_name_empty` and `identity_name_too_long`
  - `identity_color_invalid` and `identity_color_grey`
  - `identity_second_color_grey` and `identity_second_color_close`
  - `identity_logo_type`, `identity_logo_too_large`, and `identity_logo_too_small`
  - `identity_save_failed` and `identity_load_failed`

## Open questions

1. A brand hue close to a state colour (green up, coral down, amber pending) is accepted as is, because every state carries a glyph and a word. Should the screen also warn about it? The comp does not.
2. SVG logos: render through `<img>` with a strict CSP only, also strip or reject active content, or rasterise on upload?
3. `GET /api/identity` is public, so the login page shows the organisation's name and logo before sign-in. Is that acceptable for every deployment?
4. The default light accent stays hand-tuned (`#0e7799` with white text). The derivation, run on `#4cb5d5`, would give a lighter fill with dark text. The proposal keeps the hand-tuned default.
5. The product name has one field now. A second field for the English name waits for the English interface.

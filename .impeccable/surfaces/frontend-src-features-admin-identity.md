---
version: 1
slug: "frontend-src-features-admin-identity"
primary_target: "frontend/src/features/admin/identity"
related_targets: []
---

# Surface brief: identity settings

Scope: the admin's identity screen (product name, logo, brand colour, chart colours), desktop and phone, and where the saved identity lands: the top bar, the login page, the tab title and icon, and the permanent "بواسطة مجهر" credit. Mode: Operate. Lives inside the console world (DESIGN.md).
Audience: the organization's admin, once at setup and rarely after. Changing only the colour or only the logo later is as common as the first full setup.
Task: set the name, upload a logo and an optional dark variant, type a brand colour, choose chart colours (follow the brand, with an optional second colour, or fixed), check both themes, save; or return to Mijhar's identity.
Owner answers: two logo slots, the dark one optional; a colour that fails in one theme is lightened or darkened there, and only a near-grey colour is refused; a square logo sits beside the name, a wide logo stands alone; a primary colour plus an optional second colour used only by charts that follow the brand.
Constraints: PRODUCT.md (RTL, AA contrast for any client colour, four states, credit always visible). Individual chart colours stay fixed beyond the first two series. Sample identity "الرواسي" is invented and labelled as sample.

## Direction contract

THESIS: A guided stepper beside a live mirror of the product in both themes. Each step changes one thing, and the mirror shows it at true size, dark and light at once, with the contrast figures in plain sight. It refuses the flat settings form where the admin saves blind and finds the vanished dark-mode logo afterwards.

OWN-WORLD: The graphite console unchanged: a panel column, 1px seams, no shadows, Alyamama with Plex Latin, JetBrains Mono for hex values, ratios, and file sizes. The column is a vertical stepper: numbered circles, the open step filled with the accent, an amber dot and word for unsaved changes, coral for a refused value. The mirror is two seamed frames, each a tab strip, the 48px top bar at real size, and a sample board.

STORY: The admin types the name, drops the logo and, when warned, its dark variant, types the brand hex and reads where it was lightened and why, picks how charts take colour and an optional second colour, checks both frames, and saves. After saving, the console's own top bar wears the brand. Reset loads Mijhar's defaults into the draft; nothing changes until saved.

FIRST VIEWPORT: Top bar; admin sidebar with الهوية current. Header: headline الهوية with its description (no label above it; the sidebar already names الإدارة), status note, إلغاء, حفظ الهوية (the one primary). Work area: a 400px panel column at inline-start holding the four steps (اسم المنتج، الشعار، لون العلامة، ألوان الرسوم) with the open step expanded and the reset at its foot; a step holding a set value shows a drawn check in its circle; the stage fills the rest with a toolbar (اللوحة or صفحة الدخول; الوضعان, داكن, فاتح) over the dark and light frames side by side. Signature move: the mirror re-derives every token on each keystroke with real WCAG maths, and saving hands the brand to the console's own shell.

FORM: grounded structure 5 of 7 (guided steps), merged by the owner with structure 7's shared live preview, seed:e3e3311df337ce9c

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

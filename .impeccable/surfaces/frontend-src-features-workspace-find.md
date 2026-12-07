---
version: 1
slug: "frontend-src-features-workspace-find"
primary_target: "frontend/src/features/workspace/find"
related_targets: []
---

# Surface brief: find, create, period

Scope: three workspace tools around the dashboard screen, desktop and phone: the ⌘K search in the top bar, the global "جديد" menu, and the ready period filter in the dashboard's filter bar. Mode: Operate. Lives inside the dashboard world (see the dashboards brief and DESIGN.md).
Audience: managers who open and share dashboards, and analysts who build them, equal weight, desktop and phone equally.
Task: jump to a dashboard, a card, a table, or a folder by name; an admin creates a dashboard, a card in the open dashboard, or a folder; anyone changes the period and every card follows, comparisons included, and the link carries it.
Owner answers: search order left to the designer (dashboards first, then folders, then tables); "جديد" is hidden from viewers and search never creates; the KPI comparison follows the chosen period automatically.
Owner pick: the "المكان أولاً" layout, plus the type tabs from the "تبويبات النوع" layout.
Constraints: PRODUCT.md (RTL, read-only, permissions per project and folder, filters in the URL, four states). Search shows only what the person may open. No new font or package.

## Direction contract

THESIS: Every result is shown where it lives. A card sits under its dashboard and carries its folder, so finding a number also teaches the map. It refuses the flat command palette where a dozen same-looking rows hide which "الإيرادات" is which.

OWN-WORLD: The dashboard's graphite console unchanged: panel dialog on a 50% scrim, 1px seams, no shadows, one cyan working accent for the selected row's inset ring, focus, and the active tab underline. Matches are told by weight, not colour. JetBrains Mono for counts, dates, kbd hints, and table names.

STORY: A manager presses ⌘K, types "مرتجع", sees the returns dashboard with its two matching cards nested under it, presses Enter, and lands on the card, selected. They open the period chip, pick 7 days, and the KPI's "مقابل" figure moves to the seven days before. The link now says period=7d. An admin opens "جديد" and adds a card to this dashboard.

FIRST VIEWPORT: The dashboard screen at rest: top bar with the search field (⌘K hint), "جديد" for admins, avatar. Filter bar opens with the period chip ("الفترة" then the preset name and its dates). Open search: a 640px panel 16px under the top bar, input, then type tabs with counts, then results grouped by project, dashboards with their cards nested on a guide line, then tables in mono.

FORM: grounded structure, the dealt lead ("location first"), with the type tabs of dealt structure two fused in by the owner, seed:8927447ceb658f2c

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

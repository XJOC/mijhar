---
version: 1
slug: "frontend-src-features-admin-roles"
primary_target: "frontend/src/features/admin/roles"
related_targets: ["frontend/src/features/admin/permissions","frontend/src/features/admin/users"]
---

# Surface brief: written roles

Scope: the roles screens of an installed Mijhar, desktop and phone: the roles list, the role editor, the role picker on people, one person's permissions, and what a card builder sees (folder, dashboard, edit mode, card editor, locks). Mode: Operate. Lives inside the console world (DESIGN.md) and the one sidebar.
Audience: the organization's admin, who writes a role a few times a month and answers "why can this person see that?"; and the person who builds in a folder, who has no SQL.
Tasks measured: (1) write the role "sales department": sees one project, builds in one folder; (2) find why a person sees a folder.
Constraints: decided rules in docs/tracks/design-roles.md (one role per person, two ready roles, per-person extras view and browse only, builders never write SQL, building needs table browsing, public link and alert and report locks, settings stay admin only). No two regions on one screen list the same thing. Four states on every screen. No new font or package. Sample data invented and labelled.

Grounded structures, ordered by resonance before the roll: 1 outline of every project with a level per row; 2 grant sheet that holds only what is granted, plus an add picker; 3 two panes, projects then the chosen project's folders; 4 roles by folders matrix; 5 board of folder cells; 6 editor beside a live copy of the holder's sidebar; 7 step wizard. Dealt: 3 (lead), 6, 2. Chosen: 2.

Measured with twenty projects. Task 1: two panes 5 actions and a list to filter, with the other nineteen state lines to read before saving; sidebar copy 5 actions and every name twice; grant sheet 6 actions and the page then holds exactly the one project granted. Task 2: two panes need the folder's project first (person, project, read); the sidebar copy needs the source drawn inside the copy, which makes it a second editor; the grant sheet is person, type the folder's name, read its source. On a phone the sheet is one column, two panes become a drill-down, the copy becomes a hidden tab. The sidebar copy also breaks the one-list rule.

## Direction contract

THESIS: A role is a short sheet of what it grants, not a form of everything it could grant. Projects the role does not touch are not on the page, and the same sheet reads one person's access with the source on every row. It refuses the groups-by-databases matrix of dropdowns.

OWN-WORLD: The graphite console unchanged: one sidebar, seamed panels, 1px seams, no shadows, one cyan accent for selection, focus, links and the primary action. Two drawn marks carry the surface, an eye for view and a set square with pencil for build; the build mark is the same glyph in the editor, the builder's sidebar, folder head and buttons. Source is a filled tag for the role and a dashed-free outlined tag with a plus for an extra.

STORY: The admin writes the role, sees one sentence say what its holder views, builds and browses, sees table browsing switch itself on with the reason, and saves knowing how many people it reaches. Later they open a person, type a folder's name, and read where it comes from. The builder opens their folder, finds "new dashboard" only where they build, and reads in one sentence why a dashboard or card is locked.

FIRST VIEWPORT: Top bar; sidebar with the settings pages and الأدوار current. Breadcrumb, the role name as an inline 22px field, cancel and save at inline-end. Under it the role sentence as one seamed strip of three parts (views, builds, browses). Then the sheet at inline-start: project head rows with a scope control and the browse switch, folder rows with the three-position level control, build positions lit in the accent wash; a 272px column at inline-end with the holders and what building allows. Signature move: the level column, where only the build positions light, so a long sheet shows where the holder builds at a glance.

FORM: grounded structure 2 of 7 (grant sheet with an add picker), dealt by the roll, seed:bf9e8e3672594524

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

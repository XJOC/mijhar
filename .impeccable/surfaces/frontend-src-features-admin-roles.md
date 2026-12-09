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
Constraints: decided rules in docs/tracks/design-roles.md and PROJECT_PLAN 2.31. A project is a root folder and folders nest without limit. A grant on a folder, view or build, covers everything under it. Table browsing is a separate list of databases. One role per person, two ready roles, per-person extras view and browse only, builders never write SQL, changing what a builder card reads needs browse on its database, public link and alert and report locks, settings stay admin only. No two regions on one screen list the same thing. Four states on every screen. No new font or package. Sample data invented and labelled.

Grounded structures, ordered by resonance before the roll: 1 outline of every folder with a level per row; 2 grant sheet that holds only what is granted; 3 two panes, tree then the chosen folder; 4 roles by folders matrix; 5 board of folder cells; 6 editor beside a live copy of the holder's sidebar; 7 step wizard. Dealt: 3 (lead), 6, 2. Chosen: 2.

Measured with twenty projects, again after folders began to nest. Task 1: two panes read one folder at a time, so a build under an inherited view stays hidden until selected; the sidebar copy writes every folder name twice; the grant sheet takes five actions after the name (level on the project, open it, level on the folder, one database, save) and its "granted" view then holds one project. Task 2: two panes need the folder's place first; the sidebar copy needs the source drawn inside the copy; the grant sheet is person, type the folder's name, read the path with the granting folder underlined. On a phone the sheet is one column, two panes become a drill-down, the copy a hidden tab.

## Direction contract

THESIS: A role is the sheet of what it grants, not a form of everything it could grant. One folder tree shows only the granted branches until the admin asks for all of it, a grant is said once and everything under it reads as inherited, and table browsing is its own short list beside the tree. The same tree reads one person's access with the source of each grant. It refuses the groups-by-resources matrix of dropdowns.

OWN-WORLD: The graphite console unchanged: one sidebar, seamed panels, 1px seams, no shadows, one cyan accent for selection, focus, links and the primary action. Two drawn marks carry the surface, an eye for view and a set square with pencil for build; the build mark is the same glyph in the editor, the builder's sidebar, folder head and buttons. Source is a filled tag for the role and an outlined tag with a plus for an extra.

STORY: The admin writes the role, sees one sentence say what its holder views, builds and browses, is warned when it builds but browses no database, and saves knowing how many people lose what. Later they open a person, type a folder's name, and read which folder's grant gives it and from where. The builder opens their folder, finds "new dashboard" only where they build, and reads in one sentence why a dashboard, card or question is locked.

FIRST VIEWPORT: Top bar; sidebar with the settings pages and الأدوار current. Breadcrumb, the role name as an inline 22px field, cancel and save at inline-end. Under it the role sentence as one seamed strip of three parts (views, builds, browses). Then the folder tree at inline-start with its "granted | all folders" switch and search, level control per folder row, build positions lit in the accent wash; a 288px column at inline-end with table browsing per database, then the holders. Signature move: the level column, where inherited views stay quiet and only builds light, so a long tree shows where the holder builds at a glance.

FORM: grounded structure 2 of 7 (grant sheet), dealt by the roll, seed:bf9e8e3672594524

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

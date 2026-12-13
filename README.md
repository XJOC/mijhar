<div align="center">

<img src="docs/assets/logo.svg" width="110" alt="Mijhar logo" />

# Mijhar

**The open-source Metabase alternative that starts in 6 seconds and settles under 50 MB**

Dashboards, questions and alerts for MySQL, MariaDB, PostgreSQL and SQLite, in one file that never writes to your data.

[![Release](https://img.shields.io/github/v/release/XJOC/mijhar?style=flat-square&color=4cb5d5)](https://github.com/XJOC/mijhar/releases)
[![License](https://img.shields.io/badge/license-MIT-4cb5d5?style=flat-square)](LICENSE)
![Rust](https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white)
![React](https://img.shields.io/badge/React-20232a?style=flat-square&logo=react&logoColor=61dafb)
![MySQL](https://img.shields.io/badge/MySQL-4479a1?style=flat-square&logo=mysql&logoColor=white)
![MariaDB](https://img.shields.io/badge/MariaDB-003545?style=flat-square&logo=mariadb&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-003B57?style=flat-square&logo=sqlite&logoColor=white)

[العربية](README.ar.md) · [Mijhar vs Metabase](#mijhar-vs-metabase) · [Install guide](docs/deploy/install.md) · [Moving from Metabase](docs/deploy/metabase.md) · [Releases](https://github.com/XJOC/mijhar/releases)

<br />

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dashboard-dark.png" />
  <img src="docs/assets/dashboard-light.png" width="900" alt="A Mijhar dashboard with number cards, a line chart and bars" />
</picture>

</div>

## Mijhar vs Metabase

**38× faster to start. 34× less memory. A 38× smaller image. And it never writes to your data.**

| | **Mijhar** | Metabase |
| --- | --- | --- |
| ⚡ Ready after start | **6 seconds** | 227 seconds |
| 🧠 Memory | **47 MB** after a full workload and a quiet minute | 1.6 GB idle, with no dashboards |
| 📦 Docker image | **51 MB** | 1.94 GB |
| 🔒 Writes to your databases | **Never**: a read-only session, and every query checked before it runs | Whenever the database user allows it |
| 🧩 What you run | **One file**, with its own data in one SQLite file | A Java application, plus a separate database recommended for its data |
| 🌍 Arabic | **Native right to left**, with Arabic numerals, dates and the riyal sign | A translation |
| 👥 Permissions | **One role per person**, holding all of their rights | Nested groups across collections and data |
| 🔁 Coming from Metabase | **One command** moves dashboards, questions, filters and alerts | — |
| ⚖️ Licence | **MIT**: every feature, free | AGPL, with some features paid |

**Everything you use every day is here:** dashboards and filters, a no-SQL question builder, SQL, saved questions, email alerts and scheduled reports, public links, Excel and PDF export, ⌘K search, folders, trash and Google sign-in.

Work continues on the question builder for PostgreSQL and SQLite, support for BigQuery, Snowflake and SQL Server, and Slack alerts.

<sub>The Mijhar figures shown here are from the 2.3 series. Startup, idle memory and image size were measured on the same Apple-silicon Mac in Docker on 2026-12-10, with each product's latest image and default settings. Mijhar's memory after a full workload comes from [three Linux runs](docs/reports/perf-linux.md); Metabase was measured idle.</sub>

## What you get

<table>
<tr>
<td width="50%" valign="top">

### 📊 Dashboards your way
Write SQL or build without it. Fifteen chart types, tabs, text cards, and cards you drag and resize. One dashboard can mix several databases.

</td>
<td width="50%" valign="top">

### 🔁 Metabase templates
The same `{{variable}}` and `[[optional block]]` syntax, so your SQL moves as it is. [See what you can import](#moving-from-metabase).

</td>
</tr>
<tr>
<td valign="top">

### 🔔 Alerts, reports and sharing
Email alerts when a number crosses a limit, scheduled reports, public links, and Excel, PDF and CSV export.

</td>
<td valign="top">

### 🛡️ Hard limits on every query
Row limit, byte limit, timeout and a cap on concurrent queries, so one dashboard cannot take the server down.

</td>
</tr>
<tr>
<td valign="top">

### 🧰 Built for admins
⌘K search, a query log that flags slow and failing queries, a trash you restore from, and your own name, logo and colours.

</td>
<td valign="top">

### 🏠 On your server
Each organization runs its own copy. No hosted service, and no data leaves your network. Works on phones, in light and dark.

</td>
</tr>
</table>

<div align="center">
<img src="docs/assets/mobile-dark.png" width="260" alt="A dashboard on a phone, dark theme" />
&nbsp;&nbsp;
<img src="docs/assets/mobile-light.png" width="260" alt="A dashboard on a phone, light theme" />
</div>

## New in 2.4

Pick a pivot table, Sankey diagram, waterfall chart or Saudi region map after running a query. Pivots support up to 500 distinct row names and 24 column names. Totals are sums, so switch them off for averages or ratios. The map matches Arabic region names in either interface language. The [Metabase importer](docs/deploy/metabase.md) preserves supported settings when the axes are explicit and reports ambiguous mappings.

Dashboard admins can download the layout as YAML. The file describes tabs, filters, card positions and available question references. It omits queries, results and credentials. Review titles and labels before sharing it.

**Upgrading from 2.3.3.** [Back up the Mijhar database](docs/deploy/backup.md) and keep its encryption key separately. Once you save or import the new chart types, older versions cannot read the affected cards. Rolling back requires restoring the earlier backup and discards changes made since then. YAML cannot restore your database.

## Quick start

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/) and a browser. The example uses MySQL or MariaDB. For [PostgreSQL](docs/deploy/install.md#3-settings-file) or [SQLite](docs/deploy/install.md#11-sqlite-databases), set the connection URL in an environment variable and enter its name in Mijhar.

1. Run this one command in a terminal:

   ```sh
   docker run -d --name mijhar --restart unless-stopped -p 127.0.0.1:8080:8080 -v mijhar-data:/var/lib/mijhar ghcr.io/xjoc/mijhar:latest
   ```

2. Open <http://localhost:8080> in your browser. Type the address exactly like this: Mijhar refuses changes sent from any other address, even `127.0.0.1`.
3. The setup page asks for your email, your name and a password of at least 10 characters. This account is the admin.
4. Add your database at <http://localhost:8080/settings/databases> (**Settings**, then **Database connections**): press **Add database**, fill in the host, port, user, password and database name, and save. **Test connection** checks it.

> **A database on the same computer:** type `host.docker.internal` as the host, not `localhost`. Inside Docker, `localhost` is Mijhar itself.

Then build your dashboards. Everything Mijhar keeps, including the key that encrypts your database passwords, stays in the `mijhar-data` volume, so it survives restarts and updates. Only this computer can open the address. To share Mijhar with colleagues, run it on a server: the [install guide](docs/deploy/install.md) covers that, the Linux binary with systemd, building from source and backups. To move from Metabase, see [docs/deploy/metabase.md](docs/deploy/metabase.md) (in Arabic for now).

## Moving from Metabase

Run [`mijhar import-metabase --url <metabase-url>`](docs/deploy/metabase.md) without `--apply` first to preview which questions, dashboards and filters can move.

- **Automatic setup** works only for sources Metabase labels `mysql` with valid connection details. Mijhar reuses a connection with the same host, port and database name. If none matches, `--apply` creates one without a password.
- **Manual mapping** is required for PostgreSQL, SQLite and sources with missing or invalid connection details. Use `--map 2=shop` to link Metabase database ID `2` to an existing Mijhar connection with the slug `shop`.
- **SQL dialects** are unaffected by `--map`. It selects a connection without translating queries. The importer checks queries using MySQL syntax and converts supported query builder questions to SQL for MySQL and MariaDB.

## Roadmap

<div align="center">
<a href="#roadmap"><img src="docs/assets/progress-en.svg" width="720" alt="Version 1 100%, Metabase feature parity 89%, databases 67%, one-command install and languages 100%. Remaining version 2 items 100%." /></a>
<br />
<em>Roadmap snapshot updated on 2026-12-10, before Mijhar added SQLite as a data source.</em>
</div>

The chart above counts completed roadmap items at the time of the snapshot. The [install guide](docs/deploy/install.md) covers the databases Mijhar supports today.

<details>
<summary><b>Selected Metabase features</b> (9 of 9)</summary>

<br />

- [x] Dashboard tabs, text and heading cards
- [x] Five more chart types (horizontal bar, combo, funnel, gauge, progress) and a number with comparison
- [x] Filter value lists read from the database
- [x] Import of questions built without SQL: 70 of 81 in a real Metabase move become SQL cards
- [x] A question builder inside Mijhar
- [x] Click a chart to filter the dashboard or open the detail rows
- [x] Alerts when a number crosses a limit
- [x] Excel and PDF export, and a public share link for a dashboard
- [x] Pivot table, Sankey diagram, waterfall chart and Saudi region map

</details>

<details>
<summary><b>Rest of version 2</b></summary>

<br />

- [x] One-command install: a Docker image and a ready binary with every release
- [x] First-run setup in the browser, and password sign-in
- [x] Add a project database from the admin screen
- [x] English interface, and languages added by the community
- [x] Drag and resize cards on the dashboard
- [x] Organization identity: name, logo and colour
- [x] Scheduled reports and a query log
- [x] ⌘K search, a "New" button and a ready date-range filter

</details>

<details>
<summary><b>What Mijhar does not do</b></summary>

<br />

- It never writes to your databases.
- No row-level security and no multi-tenancy.
- No hosted service: you run it yourself.

</details>

<details>
<summary><b>For developers</b></summary>

<br />

```sh
just check        # full quality gate
just test-db      # engine tests against real MySQL and MariaDB (needs Docker)
just dev-server   # the server
just dev-web      # the interface
just mem          # memory check
```

The plan is in [PROJECT_PLAN.md](PROJECT_PLAN.md), the coding rules in [AGENTS.md](AGENTS.md), and build progress in [docs/progress.md](docs/progress.md). These are in Arabic.

</details>

## License

[MIT](LICENSE)

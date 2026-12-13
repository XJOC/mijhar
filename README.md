<div align="center">

<img src="docs/assets/logo.svg" width="110" alt="Mijhar logo" />

# Mijhar

**A lightweight, open-source alternative to Metabase**

Read-only SQL dashboards and a table explorer for MySQL, MariaDB, PostgreSQL and SQLite in one small binary.

[![Release](https://img.shields.io/github/v/release/XJOC/mijhar?style=flat-square&color=4cb5d5)](https://github.com/XJOC/mijhar/releases)
[![License](https://img.shields.io/badge/license-MIT-4cb5d5?style=flat-square)](LICENSE)
![Rust](https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white)
![React](https://img.shields.io/badge/React-20232a?style=flat-square&logo=react&logoColor=61dafb)
![MySQL](https://img.shields.io/badge/MySQL-4479a1?style=flat-square&logo=mysql&logoColor=white)
![MariaDB](https://img.shields.io/badge/MariaDB-003545?style=flat-square&logo=mariadb&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-003B57?style=flat-square&logo=sqlite&logoColor=white)

[العربية](README.ar.md) · [Install guide](docs/deploy/install.md) · [Moving from Metabase](docs/deploy/metabase.md) · [Releases](https://github.com/XJOC/mijhar/releases)

<br />

<a href="#roadmap"><img src="docs/assets/progress-en.svg" width="720" alt="Version 1 100%, Metabase feature parity 89%, databases 67%, one-command install and languages 100%. Remaining version 2 items 100%." /></a>
<br />
<em>Roadmap snapshot updated on 2026-12-10, before Mijhar added SQLite as a data source.</em>

<br /><br />

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dashboard-dark.png" />
  <img src="docs/assets/dashboard-light.png" width="900" alt="A Mijhar dashboard with number cards, a line chart and bars" />
</picture>

</div>

## Why Mijhar

<table>
<tr>
<td width="50%" valign="top">

### ⚡ Small
One executable serves the interface and the API. Its own data is one SQLite file. In [three Linux arm64 tests](docs/reports/perf-linux.md), Mijhar used 46.4–47.6 MB after one minute of idle time following a mixed workload. Peak memory reached 90.4 MB. The runtime Docker image measured 51 MB locally.

</td>
<td width="50%" valign="top">

### 🔒 Read-only by construction
A read-only database user per project, a read-only session, and a parser that rejects anything but one `SELECT`. It never writes to your databases.

</td>
</tr>
<tr>
<td valign="top">

### 🔁 Metabase templates
Keep the same `{{variable}}` and `[[optional block]]` syntax. [See what you can import](#moving-from-metabase).

</td>
<td valign="top">

### 🧭 Right-to-left first
Switch between right-to-left Arabic and left-to-right English. The Arabic interface supports Arabic numerals, dates and the riyal sign.

</td>
</tr>
<tr>
<td valign="top">

### 🛡️ Hard limits on every query
Row limit, byte limit, timeout and a cap on concurrent queries, so one dashboard cannot take the server down.

</td>
<td valign="top">

### 🏠 Self-hosted
Each organization runs its own copy on its own server. No hosted service, and no data leaves your network.

</td>
</tr>
</table>

## Moving from Metabase

Run [`mijhar import-metabase --url <metabase-url>`](docs/deploy/metabase.md) without `--apply` first to preview which questions, dashboards and filters can move.

- **Automatic setup** works only for sources Metabase labels `mysql` with valid connection details. Mijhar reuses a connection with the same host, port and database name. If none matches, `--apply` creates one without a password.
- **Manual mapping** is required for PostgreSQL, SQLite and sources with missing or invalid connection details. Use `--map 2=shop` to link Metabase database ID `2` to an existing Mijhar connection with the slug `shop`.
- **SQL dialects** are unaffected by `--map`. It selects a connection without translating queries. The importer checks queries using MySQL syntax and converts supported query builder questions to SQL for MySQL and MariaDB.

## Mijhar vs Metabase

Measured on the same machine (Apple-silicon Mac, Docker, 2026-12-10), right after start, with no dashboards:

| | Mijhar 2.3 | Metabase (latest image) |
| --- | --- | --- |
| Ready after | 6 s | 227 s |
| Memory one minute after start | 3 MB | 1.6 GB |
| Memory after load and a quiet minute (Linux) | 46 to 48 MB | grows with use |
| Docker image size | 51 MB | 1.94 GB |

Metabase figures come from one run with its default settings and vary with the machine and the data. Mijhar's load comes from the repository's measurement script (`just mem`).

### What differs

| | Mijhar | Metabase |
| --- | --- | --- |
| Writing to your databases | Never: a read-only session, and every query checked before it runs | Allowed if the database user allows it |
| Running it | One executable; its own data is one SQLite file | A Java application; a separate PostgreSQL or MySQL database is recommended for its data |
| Arabic | Built in, every screen right to left | A UI translation |
| Permissions | One role per person, holding all their rights | Groups, with permissions on groups and data |
| Licence | MIT | AGPL for the free edition; some features are paid |
| Moving over | One command imports dashboards, questions and alerts from Metabase | — |

**In both:** dashboards and filters, a no-SQL question builder, SQL, saved questions, email alerts and scheduled reports, public links, Excel and PDF export, search, folders, Google sign-in.

**In Metabase and not yet in Mijhar:**
- Databases beyond MySQL, MariaDB, PostgreSQL and SQLite, such as BigQuery, Snowflake and SQL Server.
- The question builder on databases other than MySQL and MariaDB.
- Slack alerts, embedding in another site, models and metrics, X-rays.

## New in 2.4

Pick a pivot table, Sankey diagram, waterfall chart or Saudi region map after running a query. Pivots support up to 500 distinct row names and 24 column names. Totals are sums, so switch them off for averages or ratios. The map matches Arabic region names in either interface language. The [Metabase importer](docs/deploy/metabase.md) preserves supported settings when the axes are explicit and reports ambiguous mappings.

Dashboard admins can download the layout as YAML. The file describes tabs, filters, card positions and available question references. It omits queries, results and credentials. Review titles and labels before sharing it.

**Upgrading from 2.3.3.** [Back up the Mijhar database](docs/deploy/backup.md) and keep its encryption key separately. Once you save or import the new chart types, older versions cannot read the affected cards. Rolling back requires restoring the earlier backup and discards changes made since then. YAML cannot restore your database.

## What is in 1.0.0

- Dashboards built from SQL cards: number, line, bar, area, pie and table.
- Dashboard filters kept in the link, so a filtered dashboard can be shared.
- One dashboard can hold cards from several databases.
- Table explorer: sort, search in a column, jump across foreign keys, export CSV that opens correctly in Excel.
- Sign-in with Google or any OpenID Connect provider. Admins and viewers, with permissions per project and per folder. (Version 2 replaces these with one role for each person, holding every permission: the folders they view or build in, and the databases they use.)
- Dark and light themes, and a layout that works on phones.

<div align="center">
<img src="docs/assets/mobile-dark.png" width="260" alt="A dashboard on a phone, dark theme" />
&nbsp;&nbsp;
<img src="docs/assets/mobile-light.png" width="260" alt="A dashboard on a phone, light theme" />
</div>

## Roadmap

The chart above counts completed roadmap items at the time of the snapshot. The [install guide](docs/deploy/install.md) covers the databases Mijhar supports today.

<details>
<summary><b>Metabase parity, item by item</b> (8 of 9)</summary>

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
- [x] Dashboard layout export in YAML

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

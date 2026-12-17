<div align="center">

<img src="docs/assets/logo.svg" width="84" alt="" />

# Mijhar

**Lightweight, self-hosted business intelligence.**

A read-only alternative to Metabase that speaks your language, right-to-left included.<br />
[Download the latest stable release for Linux](https://github.com/XJOC/mijhar/releases/latest).

[![Release](https://img.shields.io/github/v/release/XJOC/mijhar?style=flat-square&color=4cb5d5)](https://github.com/XJOC/mijhar/releases)
[![License](https://img.shields.io/badge/license-MIT-4cb5d5?style=flat-square)](LICENSE)
![Rust](https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white)

[Quick start](#quick-start) · [Migration](#moving-from-metabase) · [Install guide](docs/deploy/install.md) · [Performance and features by release](docs/releases/history.md) · [العربية](README.ar.md)

<picture>
  <source media="(prefers-reduced-motion: no-preference) and (prefers-color-scheme: dark)" type="image/webp" srcset="docs/assets/dashboard-dark.webp" />
  <source media="(prefers-reduced-motion: no-preference)" type="image/webp" srcset="docs/assets/dashboard-light.webp" />
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dashboard-dark.png" />
  <img src="docs/assets/dashboard-light.png" width="900" alt="Sample store dashboard with sales, orders, new customers, returns, daily sales and a breakdown by city" />
</picture>

Sales by channel · Sample data · Development build · [Phone&nbsp;view](docs/assets/mobile-light.png)

</div>

## Table and column permissions in the 2.11 source build

**Under verification. The stable release is v2.10.0.** Upgrading leaves permissions unchanged. Only an administrator can enable protection for a MySQL or MariaDB connection. Open **Field permissions** on the connection. For first activation, keep or reduce each non-admin role’s existing grant, review every page of the impact preview and confirm. Roles without a grant keep no access. PostgreSQL and SQLite are excluded.

- **Browse selected columns** on supported MySQL 8 and MariaDB 11 configurations lets people search, sort, filter and export CSV from one base table at a time. They see **all rows** and the full contents of each selected cell. New columns stay excluded. This scope grants no relationships, query builder or SQL access.
- **Saved questions and dashboards** require folder access and all fields on every protected source they use. One card or filter on a second source can hide the entire dashboard, even a page showing only totals. Protected dashboards lose public links, alerts and scheduled reports.
- **All fields** includes future additions. Suspend the source before changing its schema or connection target, then review all roles before resuming. [Administrator’s guide](docs/deploy/fields-en.md) · [العربية](docs/deploy/fields.md)

## Mijhar vs Metabase

| Metric | Mijhar | Metabase | Ratio |
| --- | ---: | ---: | ---: |
| Server startup | 6 s (2.3) | 227 s | ≈38× |
| Local Docker image | 48.2 MB (2.8.1) | 1.94 GB | ≈40× |
| Server memory | 38.1 MiB (2.8.1, after load) | ≈1.6 GB (idle, no dashboards) | ≈40× |

Both startup times and all Metabase readings come from the 10 December 2026 Docker test on an Apple silicon Mac with the Metabase image then tagged `latest`. The ratios divide the reported Metabase reading by the Mijhar reading in the same units. Only the startup row comes from a single side-by-side test. [Docker test report](docs/reports/readme-launch.md)

The Mijhar 2.8.1 image size is the local size shown by `docker image ls` on Linux arm64. MB and GB use decimal units. One MiB is 1,048,576 bytes. [2.8.1 measurement method](docs/reports/readme-281.md)

Mijhar memory is median server RSS on Linux arm64 after 60 seconds of rest following a MySQL load test. The median peak was **88.6 MiB** across three runs. The earlier 2.7.1 test recorded 37.0 MiB after rest. [2.8.1 memory test](docs/reports/readme-281.md) · [2.7.1 memory test](docs/reports/perf-271.md#الذاكرة-وزمن-الاستجابة)

### Linux downloads

| Architecture | 2.8.1 compressed archive | 2.8.1 extracted executable |
| --- | ---: | ---: |
| arm64 | 12.50 MB | 23.36 MB |
| amd64 | 13.16 MB | 26.18 MB |

Archive sizes are for the `.tar.gz` release assets. Extracted sizes are for the executable alone. [Exact sizes and verification](docs/reports/readme-281.md)

### Dashboard opening time

The 2.8.0 frontend candidate was compared with its baseline in Chromium on the same machine, using the same 2.7.1 server and SQLite test data. These medians run from opening a direct link with the browser cache disabled to all visible numbers being drawn. Each cell shows the time in milliseconds before the changes and with the candidate. Mobile results come from simulation. [Benchmark and test conditions](docs/reports/perf-280.md#النتائج)

| Numeric cards | Desktop | Simulated mobile |
| --- | ---: | ---: |
| 4 | 160.6 → 147.15 | 1,529.7 → 1,206.15 |
| 32 | 194.75 → 188.75 | 1,783.45 → 1,454.45 |

Mijhar is [open source](LICENSE) with **no per-user fees**.

## Quick start

Start [Docker Desktop](https://www.docker.com/products/docker-desktop/). For **MySQL or MariaDB**, run the command below. For [SQLite](docs/deploy/install.md#11-sqlite-databases), use the guide’s command to mount your file and pass its location at startup. For [PostgreSQL](docs/deploy/install.md#3-settings-file), set the connection URL in `SALES_DB_URL` and add `-e SALES_DB_URL` before the image name.

```sh
docker run -d --name mijhar --restart unless-stopped -p 127.0.0.1:8080:8080 -v mijhar-data:/var/lib/mijhar ghcr.io/xjoc/mijhar:latest
```

1. Open <http://localhost:8080> using that exact address. Create the admin account with your name, email and a password of 10 to 128 characters.
2. In [Database connections](http://localhost:8080/settings/databases), enter a display name and an identifier such as `shop-1` using lowercase English letters, digits and hyphens. Choose the database type, fill in the connection fields and select **Add database**. For MySQL or MariaDB on this computer, use `host.docker.internal` as the host. For SQLite or PostgreSQL, enter the environment variable’s name.
3. Open the database by name under **All databases**. Select **Test connection** and wait for **Connection succeeded**.
4. On **Home**, select **New project** and give it a name. In the project, choose **New → New dashboard**. On mobile, **+** opens the New menu.
5. Choose **New → SQL query**. Name your question, select the database and enter a read-only query. Choose **Run**, then **Save question**. With MySQL or MariaDB, **New → Question** also offers a visual builder.
6. On the saved question page, select **Add to a dashboard**, choose the dashboard and confirm with **Add to dashboard**.

Only this computer can reach Mijhar with these settings. The `mijhar-data` volume keeps its SQLite database and encryption key across restarts. To share your dashboard with your team, [deploy Mijhar on a server](docs/deploy/install.md#2-on-a-server-docker-with-a-settings-file).

## What you can do

- **Build one dashboard from several databases.** Write SQL for any supported database or use the visual builder for MySQL and MariaDB. Save questions, choose from 15 visualizations and arrange cards across tabs.
- **Explore a number.** Click a chart to filter the dashboard or inspect its rows. Follow relationships in the table explorer, then send a link with your filters intact.
- **Use it in any language.** The interface ships complete in English and Arabic, with machine translations in German, Spanish, French, Portuguese, Turkish, Russian, Japanese and Simplified Chinese. A new language is one translation file. Right-to-left layouts are first class, and dates follow the chosen language. The optional Saudi riyal symbol is one of the details. SQL stays left to right.
- **Keep the team informed.** Set email alerts, schedule reports, share a public link or export to Excel, PDF and CSV.
- **Run a single executable.** Mijhar stores settings in SQLite. Customize your name, logo and colors, then use the query log to investigate slow dashboards.
- **Control access.** Each person has one role with folder and database permissions. Grant **Build** on a folder and **Builder** on a MySQL or MariaDB database to let people save visual questions without writing SQL. Choose **With SQL** to allow handwritten queries. The middle level on PostgreSQL and SQLite allows browsing. Mijhar opens read-only sessions, checks queries and limits rows, bytes, runtime and concurrency.

<details>
<summary>See the dashboard on a phone</summary>

<p align="center">
  <img src="docs/assets/mobile-light.png" width="260" alt="Sample sales dashboard on a phone in light mode" />
  <img src="docs/assets/mobile-dark.png" width="260" alt="The same dashboard in dark mode" />
</p>

</details>

## What’s new in 2.10.0

Share selected metrics through a temporary assistant link and review each proposal in Mijhar. Replace older password-based connectors when upgrading. The interface now includes ten languages.

Import dashboard drafts with named tabs and questions from multiple databases. The Metabase import report now explains question reuse. In [40 paired desktop runs](docs/reports/board-speed.md), a dashboard with 32 numeric cards finished in a median 150.3 ms, down from 182.95 ms. [2.10.0 release notes](docs/releases/v2.10.0.md) · [2.8.1](docs/releases/v2.8.1.md) · [2.8.0](docs/releases/v2.8.0.md)

For older upgrades, see the release notes for [2.7.1](docs/releases/v2.7.1.md), [2.7.0](docs/releases/v2.7.0.md), [2.6.0](docs/releases/v2.6.0.md) and [2.5.0](docs/releases/v2.5.0.md), including migration from 2.3.2, 2.3.3 or 2.4.0. [Back up Mijhar before upgrading](docs/deploy/backup.md).

## Draft questions and dashboards with your assistant

The [local MCP connector](docs/deploy/mcp.md#english) shares only selected labels and operations under a 30-minute link. Access starts disabled for every role. Review the generated SQL, destination and audience in Mijhar before publishing. Upgrade both ends together and retire any password-based connector settings. Use Node.js 22.13 or later.

**2.11 source build under verification.** Open **Connect an AI assistant** from your account menu. Set up the local client, then separately approve the names to share. Keep the one-time private file out of chat and client configuration. Linking requires a role sharing policy, folder Build permission, SQL access and all fields on a protected source. Losing eligibility revokes the link. Publishing checks every viewer’s access to protected sources again, even when the audience size stays the same.

For separate manual drafting, the [authoring guide](frontend/public/llms.txt) includes a synthetic example. Only disclose information approved for the assistant provider. Keep credentials, private rows, results and connection details out of chat.

> Read the guide and draft a monthly sales dashboard with total sales, the top ten cities and a region filter. Ask about the database engine, the definition of sales and any missing fields. Return one importable Mijhar JSON file with the SQL questions, dashboard and card placements. Leave the folder and database selection to me.

Choose **New → Import a dashboard draft**. Open the file or paste its JSON, choose one folder and a database for each source, then review each question. Preview checks the draft without running SQL. Approval saves the questions and dashboard together and opens the dashboard to run the queries. If your version lacks this option, save each question in the SQL editor and add it to a dashboard.

## Moving from Metabase

Preview the import from the running container. Replace the example URL with your Metabase address.

```sh
docker exec -it mijhar mijhar import-metabase --url https://metabase.example.com
```

Review the report before adding `--apply`. Mijhar understands `{{variable}}` and `[[optional block]]` templates. In one migration, the importer converted **70 of 81** visual questions to SQL for MySQL and MariaDB.

- **Automatic setup** works for sources labeled `mysql` with valid connection details. Mijhar reuses a matching host, port and database, or creates a connection without a password. Enter missing passwords after import.
- **Manual mapping** links a source to an existing connection. For example, `--map 2=shop` selects the connection named `shop` for database ID `2`. Mapping is required for PostgreSQL, SQLite and incomplete connection details. It does not translate SQL dialects.
- **After import**, review permissions. Alerts and scheduled reports arrive paused. In the 2.11 source build under verification, keep them paused for protected dashboards and [review pivot totals](docs/deploy/metabase-en.md#pivot-table-totals) on new imports.

[Metabase migration guide](docs/deploy/metabase-en.md) · [العربية](docs/deploy/metabase.md)

## Roadmap

| Milestone | Status on `main` |
| --- | --- |
| Database support | MySQL and MariaDB share a driver. PostgreSQL and SQLite have dedicated drivers. [Connect a database](docs/deploy/install.md) |
| Selected Metabase features | Dashboard tabs, visual questions, database-backed filters, chart drill-through, alerts, Excel and PDF export, and public links are available. [See what the importer supports](docs/deploy/metabase-en.md#1-preview-a-content-import) |
| Installation and access | Docker and Linux binaries, browser setup, password and Google sign-in, and role-based access for folders and databases. |
| Version 2 workspace | Drag and resize cards, customize your organization’s branding, schedule reports, inspect query history and search with ⌘K. Draft dashboards across databases and tabs. [2.10.0 release notes](docs/releases/v2.10.0.md) |
| Dashboard performance | 32 numeric cards finished in a median 150.3 ms on desktop against a 150 ms target. [Benchmark results](docs/reports/board-speed.md) |

Mijhar is designed for self-hosted, read-only access to your data. Row-level security and multi-tenancy are outside its scope.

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

## Translate Mijhar

The interface ships complete in English and Arabic. German, Spanish, French, Portuguese, Turkish, Russian, Japanese and Simplified Chinese are machine translations that await review by native speakers, so corrections are welcome. A browser language Mijhar does not list falls back to English. Adding a language takes one JSON file and one line, with no code change. Partial translations are welcome. See [Translating Mijhar](docs/translating.md).

## Contributing

[Report a bug or suggest a feature](https://github.com/XJOC/mijhar/issues), or [add a translation](docs/translating.md). If Mijhar helped you, [star the repository](https://github.com/XJOC/mijhar) and share it with another team.

## License

[MIT](LICENSE)

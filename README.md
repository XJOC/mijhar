<div align="center">

<img src="docs/assets/logo.svg" width="84" alt="" />

# MijaScope

**See deeper into your data.**

Build interactive dashboards on your own server. Connect to your databases with read-only access and explore the rows behind a chart.<br />
[Try the live demo](https://mijascope.pages.dev/#demo) · [Build a SQLite dashboard](docs/try-store.md) · [Download for Linux](https://github.com/XJOC/mijhar/releases/latest)

[![Release](https://img.shields.io/github/v/release/XJOC/mijhar?style=flat-square&color=4cb5d5)](https://github.com/XJOC/mijhar/releases)
[![License](https://img.shields.io/badge/license-MIT-4cb5d5?style=flat-square)](LICENSE)
![Rust](https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white)

[Quick start](#quick-start) · [Analytics](docs/analytics.md) · [Migration](#moving-from-metabase) · [Install guide](docs/deploy/install.md) · [Performance and features by release](docs/releases/history.md) · [العربية](README.ar.md)

<picture>
  <source media="(prefers-reduced-motion: no-preference) and (prefers-color-scheme: dark)" type="image/webp" srcset="docs/assets/dashboard-dark.webp" />
  <source media="(prefers-reduced-motion: no-preference)" type="image/webp" srcset="docs/assets/dashboard-light.webp" />
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dashboard-dark.png" />
  <img src="docs/assets/dashboard-light.png" width="900" alt="Sample store dashboard with sales, orders, new customers, returns, daily sales and a breakdown by city" />
</picture>

Sales by channel · Sample data · [Phone&nbsp;view](docs/assets/mobile-light.png)

</div>

## New in v2.20

Every screen has a new look. A question’s answer fills its page, text and buttons are larger, and the visual builder starts with a few large steps.

- **Charts:** draw a series for each value of a second column, stack the parts or show their shares, and add a goal line. Click one part to open its rows or filter the dashboard.
- **Dashboards:** copy one, let it refresh itself, or fill a wall screen with it. Anyone can order a card’s table by its column heads.

[Everything new in v2.20](docs/releases/v2.20.0.md#mijhar-v2200)

## Analytics in v2.12.0

[Try six tasks with four sample orders](docs/analytics.md). Link region and city filters, open another dashboard from a bar, compare complete days and count buyers across pivot levels. Then approve a data model and review how a discount changes a shared sales metric.

**Check access first.** Links grant no access. Non-admins need folder access and **all tables and columns** of every protected database a dashboard uses. Browsing chosen columns still exposes **all rows**. [Table and column permissions, and safe schema changes](docs/deploy/fields-en.md)

## Quick start

MijaScope is [open source](LICENSE) with **no per-user fees**. The app and installation guides still say **Mijhar**. The executable and Docker image keep the name `mijhar`.

To install [v2.20.0](https://github.com/XJOC/mijhar/releases/tag/v2.20.0) locally, start [Docker Desktop](https://www.docker.com/products/docker-desktop/). For **MySQL or MariaDB**, run the command below. For [SQLite](docs/deploy/install.md#11-sqlite-databases), use the guide’s command to mount your file and pass its location at startup. For [PostgreSQL](docs/deploy/install.md#3-settings-file), set the connection URL in `SALES_DB_URL` and add `-e SALES_DB_URL` before the image name.

```sh
docker run -d --name mijhar --restart unless-stopped -p 127.0.0.1:8080:8080 -v mijhar-data:/var/lib/mijhar ghcr.io/xjoc/mijhar:v2.20.0
```

1. Open <http://localhost:8080> using that exact address. Create the admin account with your name, email and a password of 10 to 128 characters.
2. In [Database connections](http://localhost:8080/settings/databases), select **Add database**. Enter a display name, choose the database type and fill in the connection fields, then select **Add database**. For MySQL or MariaDB on this computer, use `host.docker.internal` as the host. For SQLite or PostgreSQL, enter the environment variable’s name.
3. The database’s page opens and tests the connection. Wait for **Database added, and the connection works**. If it fails, correct the fields and save: every save tests again.
4. On **Home**, select **New project** and give it a name. In the project, choose **New → New dashboard**. On mobile, **+** opens the New menu.
5. Choose **New → SQL query**. Name your question, select the database and enter a read-only query. Choose **Run**, then **Save question**. With MySQL or MariaDB, **New → Question** also offers a visual builder.
6. On the saved question page, select **Add to a dashboard**, choose the dashboard and confirm with **Add to dashboard**.

Only this computer can reach MijaScope with these settings. The `mijhar-data` volume keeps its SQLite database and encryption key across restarts. To share your dashboard with your team, [deploy MijaScope on a server](docs/deploy/install.md#2-on-a-server-docker-with-a-settings-file).

## What you can do

- **Build one dashboard from several databases.** Write SQL for any supported database or use the visual builder for MySQL and MariaDB. Save questions, choose from 15 visualizations and arrange cards across tabs.
- **Explore a number.** Click a chart to filter the dashboard or inspect its rows. Follow relationships in the table explorer, then send a link with your filters intact.
- **Work in your language.** The interface ships complete in English and Arabic, with machine translations in German, Spanish, French, Portuguese, Turkish, Russian, Japanese and Simplified Chinese. A new language is one translation file. Right-to-left layouts are first class, and dates follow the chosen language. Amounts carry your organization’s currency, chosen from twenty, with the drawn Saudi riyal symbol as the default. SQL stays left to right.
- **Keep the team informed.** Eligible dashboards support email alerts, scheduled reports, public links and exports to Excel, PDF and CSV. [Check sharing limits](docs/analytics.md#sharing-and-revocation)
- **Run a single executable.** MijaScope stores settings in SQLite. Customize your name, logo and colors, then use the query log to investigate slow dashboards.
- **Control access.** Each person has one role with folder and database permissions. Select **Builds** for a folder and **Builder** for a MySQL or MariaDB database to let people save visual questions without writing SQL. Choose **With SQL** to allow handwritten queries. The middle level on PostgreSQL and SQLite allows browsing. MijaScope opens read-only sessions, checks queries and limits rows, bytes, runtime and concurrency.

<details>
<summary>See the dashboard on a phone</summary>

<p align="center">
  <img src="docs/assets/mobile-light.png" width="260" alt="Sample sales dashboard on a phone in light mode" />
  <img src="docs/assets/mobile-dark.png" width="260" alt="The same dashboard in dark mode" />
</p>

</details>

## Linux downloads and memory

The [v2.12.3 release](https://github.com/XJOC/mijhar/releases/tag/v2.12.3) includes compressed Linux archives of **13.63 MB** for arm64 and **14.34 MB** for amd64. On a Linux arm64 GitHub Actions runner, the server used **14.15 MiB** of resident memory before any dashboard queries. This is the median of five fresh starts, measured one second after the first successful health check.

[Measurements by release](docs/releases/history.md) · [Earlier MySQL load test](docs/reports/readme-281.md) · [Historical Docker comparison with Metabase](docs/reports/readme-launch.md)

## Upgrading to v2.20

[2.20](docs/releases/v2.20.0.md#mijhar-v2200) needs no migration from any 2.12 version. No setting brings the old look back. Before rolling back to 2.12.3, remove stacking from every card or restore your backup, because 2.12 cannot read a dashboard that holds a stacked card.

[2.12.3](docs/releases/v2.12.3.md#mijhar-v2123) keeps the hidden columns of a table out of mail and PDF files, and fixes the alert editor and the review of drafts. [2.12.2](docs/releases/v2.12.2.md#mijhar-v2122) opens dashboards sooner and holds about half the memory after a busy period. [2.12.1](docs/releases/v2.12.1.md#mijhar-v2121) closes gaps in how SQL queries are checked, and keeps a very long or complex one from stopping the server. From a version before 2.12, [back up the application database](docs/deploy/install.md#9-what-to-back-up) and save the key and settings separately before starting the server or trying an import. Both can apply migration 030. [2.12.0 upgrade and rollback](docs/releases/v2.12.0.md#mijhar-v2120) · [2.11.0](docs/releases/v2.11.0.md) · [2.10.0](docs/releases/v2.10.0.md) · [Earlier versions](docs/releases/history.md)

## Draft questions and dashboards with your assistant

The [local MCP connector](docs/deploy/mcp.md#english) shares only selected labels and operations under a 30-minute link. Access starts disabled for every role. Review the generated SQL, destination and audience in MijaScope before publishing. Upgrade both ends together and retire any password-based connector settings. Use Node.js 22.13 or later.

Open **Connect an AI assistant** from your account menu. Set up the local client, then separately approve the names to share. Keep the one-time private file out of chat and client configuration. Linking requires a role sharing policy, folder Build permission, SQL access and all tables and columns of a protected database. Losing eligibility revokes the link. Publishing checks every viewer’s access to protected sources again, even when the audience size stays the same.

For separate manual drafting, the [authoring guide](frontend/public/llms.txt) includes a synthetic example. Only disclose information approved for the assistant provider. Keep credentials, private rows, results and connection details out of chat.

> Read the guide and draft a monthly sales dashboard with total sales, the top ten cities and a region filter. Ask about the database engine, the definition of sales and any missing fields. Return one JSON file in the import format from the guide, including the SQL questions, dashboard and card placements. Leave the folder and database selection to me.

Choose **New → Import a dashboard draft**. Open the file or paste its JSON, choose one folder and a database for each source, then review each question. Preview checks the draft without running SQL. Approval saves the questions and dashboard together and opens the dashboard to run the queries. If your version lacks this option, save each question in the SQL editor and add it to a dashboard.

## Moving from Metabase

Preview the import from the running container. Replace the example URL with your Metabase address.

```sh
docker exec -it mijhar mijhar import-metabase --url https://metabase.example.com
```

Review the report before adding `--apply`. MijaScope understands `{{variable}}` and `[[optional block]]` templates. In one migration, the importer converted **70 of 81** visual questions to SQL for MySQL and MariaDB.

- **Automatic setup** works for sources labeled `mysql` with valid connection details. MijaScope reuses a matching host, port and database, or creates a connection without a password. Enter missing passwords after import.
- **Manual mapping** links a source to an existing connection. For example, `--map 2=shop` selects the connection named `shop` for database ID `2`. Mapping is required for PostgreSQL, SQLite and incomplete connection details. It does not translate SQL dialects.
- **After import**, review permissions. Alerts and scheduled reports arrive paused. Keep them paused for protected dashboards and [review pivot totals](docs/deploy/metabase-en.md#pivot-table-totals) on new imports.

[Metabase migration guide](docs/deploy/metabase-en.md) · [العربية](docs/deploy/metabase.md)

## Roadmap

| Area | Status on `main` |
| --- | --- |
| Database support | MySQL and MariaDB share a driver. PostgreSQL and SQLite have dedicated drivers. [Connect a database](docs/deploy/install.md) |
| Dashboards and reports | Dashboard tabs, visual questions, database-backed filters, chart drill-through, alerts, Excel and PDF export, and public links are available. [See what the importer supports](docs/deploy/metabase-en.md#1-preview-a-content-import) |
| Installation and access | Docker and Linux binaries, browser setup, password and Google sign-in, and role-based access for folders and databases. |
| Version 2 workspace | Drag and resize cards, customize your organization’s branding, schedule reports, inspect query history and search with ⌘K. Draft dashboards across databases and tabs. [2.10.0 release notes](docs/releases/v2.10.0.md) |
| Dashboard performance | See [desktop and simulated mobile tests](docs/reports/board-speed.md) for 4 and 32 cards on the v2.8.1 server. |

MijaScope is designed for self-hosted, read-only access to your data. Row-level security and multi-tenancy are outside its scope.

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

## Translate MijaScope

The interface ships complete in English and Arabic. German, Spanish, French, Portuguese, Turkish, Russian, Japanese and Simplified Chinese are machine translations that await review by native speakers, so corrections are welcome. A browser language MijaScope does not list falls back to English. Adding a language takes one JSON file and one line, with no code change. Partial translations are welcome. See [Translating MijaScope](docs/translating.md).

## Contributing

[Report a bug or suggest a feature](https://github.com/XJOC/mijhar/issues), or [add a translation](docs/translating.md). If MijaScope helped you, [star the repository](https://github.com/XJOC/mijhar) and share it with another team.

## License

[MIT](LICENSE)

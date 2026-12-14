<div align="center">

<img src="docs/assets/logo.svg" width="84" alt="" />

# Mijhar

**Lightweight, self-hosted business intelligence.**

A read-only alternative to Metabase with native Arabic and English dashboards.<br />
In our tests, Mijhar was ready in **6&nbsp;seconds** and used **under 50&nbsp;MiB** at rest.

[![Release](https://img.shields.io/github/v/release/XJOC/mijhar?style=flat-square&color=4cb5d5)](https://github.com/XJOC/mijhar/releases)
[![License](https://img.shields.io/badge/license-MIT-4cb5d5?style=flat-square)](LICENSE)
![Rust](https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white)

[Quick start](#quick-start) · [Migration](#moving-from-metabase) · [Install guide](docs/deploy/install.md) · [العربية](README.ar.md)

<picture>
  <source media="(prefers-reduced-motion: no-preference) and (prefers-color-scheme: dark)" type="image/webp" srcset="docs/assets/dashboard-dark.webp" />
  <source media="(prefers-reduced-motion: no-preference)" type="image/webp" srcset="docs/assets/dashboard-light.webp" />
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dashboard-dark.png" />
  <img src="docs/assets/dashboard-light.png" width="900" alt="Sample store dashboard with sales, orders, new customers, returns, daily sales and a breakdown by city" />
</picture>

Sales by channel · Sample data · Development build · [Phone&nbsp;view](docs/assets/mobile-light.png)

</div>

## Mijhar vs Metabase

We timed startup and measured local Docker images on the same Apple silicon Mac on 10 December 2026. We used Mijhar 2.3 and the Metabase image tagged `latest` that day.

<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/speed-en-dark.png" />
  <img src="docs/assets/speed-en-light.png" width="540" alt="Docker startup took 6 seconds for Mijhar and 227 seconds for Metabase. Local images were 51 MB and 1.94 GB respectively. Memory at rest was 49 MiB for Mijhar and about 1.6 GB for Metabase." />
</picture>
</div>

Memory comes from two separate tests. Mijhar 2.4.0 on Linux arm64 used **49.30&nbsp;MiB** after one minute at rest following a load test (median of three runs) and peaked at **83.58&nbsp;MiB** under load. Metabase used **about 1.6&nbsp;GB** at idle with no dashboards, in the Docker test above. The workloads differed, and Mijhar's was the heavier one.

<details>
<summary>Memory measurements and download sizes</summary>

Each run used PostgreSQL, 200,000 rows and up to 100 concurrent requests. We measured only the Mijhar server process. All 483 responses passed the checks across the three runs of 2.4.0.

| Metric on Linux arm64 | 2.3.3 | 2.4.0 |
| --- | ---: | ---: |
| Median at startup (MiB) | 12.14 | 12.07 |
| Highest peak (MiB) | 81.08 | 83.58 |
| Median after 60&nbsp;s idle (MiB) | 49.43 | 49.30 |
| Compressed download (MB) | 12.00 | [12.04](https://github.com/XJOC/mijhar/releases/tag/v2.4.0) |

[Run data and limits](docs/reports/readme-24.md) · [Separate MySQL test](docs/reports/perf-linux.md) · [Sources for the Docker comparison](docs/reports/readme-launch.md) (in Arabic)

</details>

Mijhar is [open source](LICENSE) with **no per-user fees**. To estimate savings, compare hosting costs on both sides and include any [Metabase subscription](https://www.metabase.com/pricing.md) you pay for.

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
- **Work in Arabic or English.** Arabic layouts run right to left, with localized dates and an optional Saudi riyal symbol. SQL stays left to right.
- **Keep the team informed.** Set email alerts, schedule reports, share a public link or export to Excel, PDF and CSV.
- **Run a single executable.** Mijhar stores settings in SQLite. Customize your name, logo and colors, then use the query log to investigate slow dashboards.
- **Control access.** Each person has one role with folder and database permissions. Mijhar opens read-only sessions, checks queries and limits rows, bytes, runtime and concurrency.

<details>
<summary>See the dashboard on a phone</summary>

<p align="center">
  <img src="docs/assets/mobile-light.png" width="260" alt="Sample sales dashboard on a phone in light mode" />
  <img src="docs/assets/mobile-dark.png" width="260" alt="The same dashboard in dark mode" />
</p>

</details>

## New in 2.5

Import a dashboard and its questions from one draft, place cards on a 24-column grid and read pie chart values in the dashboard and PDF. Long legends continue on detail pages.

### Upgrading from 2.3.2, 2.3.3 or 2.4.0

You can upgrade directly. [Back up the Mijhar database](docs/deploy/backup.md) before the first start. Save the original encryption key and configuration separately. In Docker, reuse the existing data volume and settings. Stop the old container before starting the new one.

- Mijhar upgrades its SQLite database automatically. Existing cards keep their relative positions and widths. Reload open tabs and update any integrations that write grid coordinates or widths from 4 to 24 units per row.
- If you restrict Google sign-in by domain, both the email domain and the Google Workspace domain must be allowed, even for existing accounts. [Test administrator sign-in](docs/deploy/install.md) on a separate instance before rollout. Leave `OIDC_ONLY` off unless you intend to disable password sign-in.
- To roll back, stop the new version and restore the pre-upgrade backup with the original settings and key before starting the old version. Changes since that backup will be lost. A YAML export cannot restore the database.

## New in 2.4

Pick a pivot table, Sankey diagram, waterfall chart or Saudi region map after running a query. Pivots support up to 500 distinct row names and 24 column names. Totals are sums, so switch them off for averages or ratios. The map matches Arabic region names in either interface language. The [Metabase importer](#moving-from-metabase) preserves supported settings when the axes are explicit and reports ambiguous mappings.

Dashboard admins can download the layout as YAML. The file describes tabs, filters, card positions and available question references. It omits queries, results and credentials. Review titles and labels before sharing it.

## Draft questions and dashboards with your assistant

Share the [direct link to the Mijhar authoring guide](https://raw.githubusercontent.com/XJOC/mijhar/main/frontend/public/llms.txt) in your chat. If your assistant cannot open links, download the file and attach it. Describe the relevant tables, columns and types. Keep customer rows and connection details private.

> Read the guide and draft a monthly sales dashboard with total sales, the top ten cities and a region filter. Ask about the database engine, the definition of sales and any missing fields. Return one importable Mijhar JSON file with the SQL questions, dashboard and card placements. Leave the folder and database selection to me.

Choose **New → Import a dashboard draft**. Open the file or paste its JSON, choose the folder and database, then review each question. Preview checks the draft without running SQL. Approval saves the questions and dashboard together and opens the dashboard to run the queries. If your version lacks this option, save each question in the SQL editor and add it to a dashboard.

## Moving from Metabase

Preview the import from the running container. Replace the example URL with your Metabase address.

```sh
docker exec -it mijhar mijhar import-metabase --url https://metabase.example.com
```

Review the report before adding `--apply`. Mijhar understands `{{variable}}` and `[[optional block]]` templates. In one migration, the importer converted **70 of 81** visual questions to SQL for MySQL and MariaDB.

- **Automatic setup** works for sources labeled `mysql` with valid connection details. Mijhar reuses a matching host, port and database, or creates a connection without a password. Enter missing passwords after import.
- **Manual mapping** links a source to an existing connection. For example, `--map 2=shop` selects the connection named `shop` for database ID `2`. Mapping is required for PostgreSQL, SQLite and incomplete connection details. It does not translate SQL dialects.
- **After import**, review permissions and enable the alerts and scheduled reports you want to send. They arrive paused.

[Import steps in English](docs/deploy/install.md#12-moving-from-metabase) · [Full migration guide in Arabic](docs/deploy/metabase.md)

## Roadmap

**Planned** · [Model Context Protocol (MCP)](PROJECT_PLAN.md#mcp) support will let your assistant draft questions and dashboards within your Mijhar permissions. This integration is not yet available.

<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/progress-en-dark.png" />
  <img src="docs/assets/progress-en-light.png" width="576" alt="Mijhar 2.4.0. Version 1 shipped. All 9 selected Metabase features, 3 database drivers, 6 installation and language items, and 8 other version 2 items are complete." />
</picture>
</div>

As of 13 December 2026, Mijhar supports all three planned database drivers. MySQL and MariaDB share one driver, alongside PostgreSQL and SQLite. The percentages cover the listed milestones. [Connect a database](docs/deploy/install.md) or check [Metabase import support](#moving-from-metabase).

<details>
<summary><b>Selected Metabase features</b> (9 of 9)</summary>

<br />

- [x] Dashboard tabs, text and heading cards
- [x] Five more chart types (horizontal bar, combo, funnel, gauge, progress) and a number with comparison
- [x] Filter value lists read from the database
- [x] Conversion of supported visual questions into SQL cards
- [x] A question builder inside Mijhar
- [x] Click a chart to filter the dashboard or open the detail rows
- [x] Alerts when a number crosses a limit
- [x] Excel and PDF export, and a public share link for a dashboard
- [x] Pivot table, Sankey diagram, waterfall chart and Saudi region map

</details>

<details>
<summary><b>Other version 2 features (8 of 8)</b></summary>

<br />

- [x] One-command install with Docker and a ready binary with every release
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
- Row-level security and multi-tenancy are outside the scope of Mijhar.
- You host your own instance.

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

## Contributing

[Report a bug or suggest a feature](https://github.com/XJOC/mijhar/issues), or [add a translation](docs/translating.md). If Mijhar helped you, [star the repository](https://github.com/XJOC/mijhar) and share it with another team.

## License

[MIT](LICENSE)

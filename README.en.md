<div align="center">

<img src="docs/assets/logo.svg" width="110" alt="Mijhar logo" />

# Mijhar

**A lightweight, open-source alternative to Metabase**

Read-only SQL dashboards and a table explorer for MySQL and MariaDB, in one binary under 50 MB of memory.

[![Release](https://img.shields.io/github/v/release/XJOC/mijhar?style=flat-square&color=4cb5d5)](https://github.com/XJOC/mijhar/releases)
[![License](https://img.shields.io/badge/license-MIT-4cb5d5?style=flat-square)](LICENSE)
![Rust](https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white)
![React](https://img.shields.io/badge/React-20232a?style=flat-square&logo=react&logoColor=61dafb)
![MySQL](https://img.shields.io/badge/MySQL-4479a1?style=flat-square&logo=mysql&logoColor=white)
![MariaDB](https://img.shields.io/badge/MariaDB-003545?style=flat-square&logo=mariadb&logoColor=white)

[العربية](README.md) · [Install guide (Arabic)](docs/deploy/install.md) · [Releases](https://github.com/XJOC/mijhar/releases)

<br />

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dashboard-dark.png" />
  <img src="docs/assets/dashboard-light.png" width="900" alt="A Mijhar dashboard with number cards, a line chart and bars" />
</picture>

</div>

Self-hosted: each organization runs its own copy on its own server.

## Why Mijhar

- **Small.** One executable serves the interface and the API. Its own data is one SQLite file. Memory stays under 50 MB after load (measured on Linux in Docker). Metabase is a JVM application with its own application database.
- **Arabic and right-to-left first.** The interface is built for RTL from the first line. English is in progress.
- **Read-only by construction.** A read-only database user per project, a read-only session, and a parser that rejects anything except one `SELECT` before it runs.
- **Your Metabase SQL still works.** Queries use the same `{{variable}}` and `[[optional block]]` syntax as Metabase, and an import tool moves your SQL questions, dashboards and filters.
- **Hard limits on every query.** Row limit, byte limit, timeout and a cap on concurrent queries, so one dashboard cannot take the server down.

## What is in 1.0.0

- Dashboards built from SQL cards: number, line, bar, area, pie and table.
- Dashboard filters, kept in the link so a filtered dashboard can be shared.
- One dashboard can hold cards from several databases.
- Table explorer: sort, search in a column, jump across foreign keys, export CSV that opens correctly in Excel.
- Sign-in with Google or any OpenID Connect provider. Two roles (admin and viewer) with permissions per project and per folder.
- Dark and light themes.
- Metabase import tool for SQL questions, dashboards and their filters.

## What is being built now (version 2)

Dashboard tabs, text and heading cards, five more chart types, filter value lists read from the database, a question builder for people who do not write SQL, import of Metabase questions built without SQL, an English interface, ready-made Docker images and binaries, and a first-run setup in the browser.

## What Mijhar does not do

- It never writes to your databases.
- No PostgreSQL or SQLite sources yet (planned).
- No row-level security and no multi-tenancy.
- No hosted service: you run it yourself.

## Quick start

Version 1.0.0 is built from source (Rust, Node.js 22 and `just`) or with Docker:

```sh
git clone https://github.com/XJOC/mijhar.git
cd mijhar
just release        # builds target/release/mijhar
```

Then follow the [install guide](docs/deploy/install.md) for the settings file, the first admin and HTTPS. The guide is in Arabic for now.

## Moving from Metabase

See [docs/deploy/metabase.md](docs/deploy/metabase.md) (Arabic). The export script keeps question SQL and dashboard structure and leaves out result data.

## License

[MIT](LICENSE).

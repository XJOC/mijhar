# Moving dashboards from Metabase to Mijhar

[العربية](metabase.md)

| What you want to do | Where to start |
| --- | --- |
| Bring over questions, dashboards and related content | [Preview a content import](#1-preview-a-content-import) in the terminal. |
| Copy card positions and sizes onto dashboards you already have in Mijhar | [Match an existing dashboard’s layout](#4-match-an-existing-dashboards-layout) in the browser. |

Both workflows are available in **v2.8.1**. The expanded [repeat-import report](#reading-a-repeat-import) is available from **v2.10.0**.

## Protected sources

Neither upgrading nor mapping a Metabase database enables protection. For MySQL or MariaDB, an administrator must [review every role and confirm protection on the connection](fields-en.md). Metabase field filters are query inputs and grant no access.

Check the mapped connections for reused questions, detail queries and filter values. A viewer needs folder access and all tables and columns of every protected database. A single filter on a second database can hide the whole dashboard from someone who only browses chosen columns. Public links, alerts and scheduled reports are unavailable for protected dashboards. Layout matching also checks access at preview and application. A suspended source can block a match even for an administrator.

## 1. Preview a content import

> **[Back up the Mijhar application database](install.md#9-what-to-back-up) before the first preview.** Keep the encryption key and configuration separate from the backup. When upgrading from 2.11 to 2.12, make the backup with 2.11 and stop the old server before opening the file with 2.12.
>
> Opening the file applies pending migrations, including `030`, even without `--apply` and before the importer checks `--map` destinations. To roll back, restore the pre-upgrade backup with its matching version, key and configuration.

Start with a test instance of each app. For a rehearsal, imagine a Metabase collection named **Sample shop** with a **Monthly sales** dashboard, a **Total sales** question and a **Region** filter. Use a test data source with sales of 120 for North and 80 for South. In the question, use a text variable named `region` and bind it to the dashboard’s **Region** filter. For this example, assume the Metabase **database ID** is `2` and you have added a Mijhar database connection with slug `shop` that reads the same data.

1. Complete Mijhar’s first administrator setup and test its connection to the data source. The commands below assume a running Docker container named `mijhar`. With a binary installation, run `mijhar import-metabase` as the service user with the same `DATABASE_PATH` as the server. [Installation and first admin setup](install.md#6-first-admin)
2. In Metabase, create a temporary API key under **Admin settings → Settings → Authentication → API Keys**, using the **Administrators** group for a complete import. Use the HTTPS address reachable from Mijhar. A key with limited access can produce an incomplete report.
3. Replace the example URL and mapping below. Paste the key at the hidden prompt. The importer reads definitions visible to the key across the Metabase site. Use a test Metabase instance containing the sample for a one-dashboard rehearsal.

```sh
docker exec -it mijhar mijhar import-metabase \
  --url https://metabase.example.com --map 2=shop
```

Only `--apply` saves imported content in Mijhar. The preview checks definitions and prints a report in Arabic without executing the source SQL or copying data rows. Review the destination databases and folder paths, skipped questions and dashboards, chart fallbacks and filter conversion notes.

- If you use the standalone `metabase-import` tool for exported files, `--dry-run` also applies pending migrations. Its `--report` option overwrites the named file even in preview. Choose a private path separate from the database and its backup.
- Repeat `--map ID=SLUG` for each database to map explicitly. For Metabase sources labeled `mysql` with sufficient connection details, Mijhar can reuse a matching host, port and database or create a connection without a password. Set explicit mappings for PostgreSQL, SQLite and sources the importer cannot set up automatically. A mapping selects a destination and SQL dialect checks still apply.
- Treat the report and any export files as private. Reports can contain internal names and recipient email addresses. Exports can also include SQL, literal filter values and card text. Paste the key at the prompt to keep it out of the command line and shell history. The importer uses a temporary directory for filtered metadata and removes it when the run finishes. It excludes database passwords, SSH keys and SSL certificates.
- Read the skip reasons. Personal and archived collections are excluded. Supported visual questions and SQL field filters can be converted for MySQL or MariaDB sources labeled `mysql`. Visual questions and SQL questions that need field-filter conversion are skipped when mapped to PostgreSQL or SQLite. Unsupported expressions can also cause skips, and some visualizations fall back to tables. Existing Metabase public links are excluded. [Detailed conversion rules in Arabic](metabase.md)

### Pivot table totals

**The following import rules apply since v2.11.0.** [Five sample cards with generated data (Arabic)](metabase-card-check.md)

Mijhar calculates totals by adding the cells. When the final MBQL stage identifies the single value column as an average, distinct count, minimum or maximum, the importer keeps the cells and hides row and column totals. This includes multi-stage questions and other visual questions converted to SQL without an editable builder definition. If any total would have been visible, the preview and import reports flag the card with “جزء من إعدادات الرسم الإضافية” (some chart settings omitted).

For new imports identified as native SQL in legacy or MBQL5 exports, each axis defaults to hidden totals. An explicit show or hide setting applies independently to that axis. If the importer hides one or both default totals, it flags the card once in preview and once on import. Review explicitly enabled totals manually. The importer never infers the aggregate from a column name or SQL text.

MBQL sums and regular counts keep their total settings. The importer also preserves the settings when it cannot match the aggregate to the value column or when evidence of the question type is missing or conflicting. Repeating an import leaves existing dashboards unchanged.

### Reading a repeat import

The Metabase question ID and the Mijhar question ID are local to their respective apps. For example, Metabase question `42` might be saved as Mijhar question `17`. Compare the folder, title, database and query text before deciding whether a question represents the same result.

In **v2.8.1**, a repeat import skips an existing dashboard with the same title in the same folder, including one in the trash. Moving or renaming the dashboard or its folder can lead to a second copy. A saved question with the same title, folder, database and query text can be reused. If the title is unique in the folder on both sides and the database matches, the importer can also reuse the saved question with its current local SQL. A card can keep its own query when sharing would change its filter bindings or the matching question is in the trash.

**From v2.10.0**, the report distinguishes a match on query text from reuse based on a unique title and matching database. It lists up to 30 matched questions, starting with ones whose text differs, and shows both IDs and how many new dashboards will use each question. It also identifies source question and dashboard IDs for cards that keep their own query, and distinguishes a repeat title in the same import from a dashboard already in the destination. When the query text differs, run both questions with equivalent filter values to check the results.

## 2. Apply the import

Once the preview matches your intent, run the same command against the same destination with the same mappings and add `--apply`. If the import fails partway through, earlier changes can remain. Fix the cause and retry with the same names and folder paths to avoid duplicates.

```sh
docker exec -it mijhar mijhar import-metabase \
  --url https://metabase.example.com --map 2=shop --apply
```

Enter any missing database passwords under **Settings → Databases** and test the connections. Review folder and database permissions before giving people access. Alerts and dashboard subscriptions arrive paused as alerts and scheduled reports. Review recipients, filters and schedules before enabling them on eligible dashboards. Revoke the temporary Metabase key when the import and any repeat previews are complete.

## 3. Check results and customize filters

1. Open **Monthly sales** in both apps. The sample should show 200 with the filter cleared and 120 with **North** selected. Compare against the same data and time zone, especially when filtering timestamps or comparing the last day of a date range. The import preview checks definitions, so do this comparison after import.
2. In Mijhar, open the dashboard on desktop and choose **Edit → Dashboard filters** to review filter labels, value types, single or multiple selection and allowed values. For a SQL-backed card, keep the filter’s **Name in SQL** aligned with the template variable, such as `{{region}}`. Change the displayed title independently via **Title shown to the viewer**. Review both the question and the dashboard when several cards share a question.
3. For a newly imported dashboard, supported fixed defaults carry over when the type, allowed values and card bindings agree. Supported relative defaults such as “last 30 days” also carry over for compatible date ranges. Check whether today is included and match the source time zone to `REPORTS_UTC_OFFSET`. Review any defaults flagged in the report. For a converted date-range field filter, look for separate `_from` and `_to` inputs. If Metabase put the filter inside one optional SQL block, test both endpoints together. Open the dashboard URL without filter parameters to check imported defaults.

## 4. Match an existing dashboard’s layout

Use this workflow when **Monthly sales** and its cards already exist in Mijhar. The browser workflow updates card positions, sizes and reading order. If you need the questions, SQL or filters, use the content import.

1. As a Mijhar administrator, open **Settings → Metabase layouts** for a batch, or the dashboard’s **… → Match Metabase layouts** menu for a single dashboard.
2. Select **Choose files to preview** and choose a layout JSON file or detail JSON from a prior export’s `dashboards` directory. The file must contain dashboard names, IDs, tabs, and card definitions with their positions and question names. The combined file limit is 8 MiB. The browser sends layout metadata, names and card text to Mijhar for preview. Keep the original export private. For live layouts, choose **Connect directly with an API key** and use the Metabase HTTPS URL and a key scoped to read the dashboards. For one dashboard, use its full Metabase dashboard URL.
3. Expand a dashboard to compare **Current** and **Proposed** by tab. Batch matching uses a unique dashboard name, then matches tab names and the names of question cards or the text and type of text cards. Different question IDs are expected. If **Total sales** was renamed to **Sales total** locally, use **Match cards**, choose the corresponding card of the same type in the same tab and select **Preview matches**. Cards found only in Mijhar keep their saved positions. Review skipped dashboards for unclear matches, different tabs, or overlaps.
4. Review the proposed layout and clear the selection for any dashboard you want to exclude. Choose **Apply to selected**. If a selected dashboard changes after preview, Mijhar rejects the batch. Preview again before applying.

The desktop layout uses 24 columns and rounds card heights to one, two or three rows. On phones, check the reading order after applying.

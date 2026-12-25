# Choose which tables and columns each role sees

[العربية](fields.md) · since v2.11.0

**Upgrading leaves protection off until an admin turns it on for each database.** First make sure you control schema and destination changes. Restrict any other connections or views exposing the same data. Wait with protection if you cannot do both.

## Check the database

- Table and column permissions are available for MySQL and MariaDB only. They cannot be turned on for PostgreSQL or SQLite.
- Selected browsing requires a server recognized as MySQL 8 or MariaDB 11, `lower_case_table_names=0` and `utf8mb4` for the client, connection and results. The current database name must exactly match the configured name.
- Choose ordinary columns in permanent InnoDB base tables. Views, hidden or generated columns and unverifiable definitions are excluded. Eligible types are `tinyint`, `int`, `bigint`, `decimal`, `double`, `bit`, `date`, `datetime`, `timestamp`, `varchar`, `text` and `longtext`. MySQL also supports `json`. MariaDB reports its JSON alias as `longtext`.

## Turn protection on

1. Sign in as an admin. Go to **Settings → Data → Database connections**, open the database and select **Table and column permissions**. Check the database’s name and the protection’s state at the top.
2. Open each role that uses the database and choose what stays for it. On first activation you can keep or reduce existing access. Roles that don’t use the database are named in a line under the list and will see nothing of it.
3. For browsing only, select **Chosen columns**, then **Choose columns**. Find a table, open it and tick at least one column. Use **Back to tables** to add another table, and **Done** when you finish. **Choose all columns** saves a fixed list. Each role can have up to 64 tables and 512 columns per database within a 64 KiB list.
4. For full access, select **All tables and columns** and agree that it takes in whatever is added later. Tick **Allow handwritten SQL too** only if needed and available. Creating questions requires build permission in the folder. Choose **Nothing** for roles that do not need the database.
5. Select **Preview impact**. If a role still waits for a choice, the button takes you to it. The whole impact stands on one page: who is affected and what disappears for them, then who stays as they are, then what stops or is revoked. If someone needs a total that will disappear, wait with protection instead of granting access to every row for one figure.
6. Tick both agreements, to the impact and to your control over changes to the database. Select **Turn protection on** and check for **Protection is on**. Later, change only the affected roles, preview again and select **Save changes**. If the review conflicts or expires after ten minutes, select **Restart preview**.

## What changes

- **Chosen columns expose every row and the entire value, including JSON contents.** People can browse one table at a time, search, sort, filter by equality and download CSV within the selection. They cannot follow relationships, use the query builder, write SQL, import drafts or connect an assistant on this database.
- Non-admins need folder access and **all tables and columns** in **every protected database** used by a question or dashboard. A filter on a second database or a card’s detail query can hide the entire dashboard, including totals and downloads. Originals remain stored. Folder access alone cannot restore hidden items from Trash.
- Mijhar revokes public links for affected dashboards and blocks new ones while protection applies. Reports and alerts stop even for admins and even if a report omits the card. An entire [assistant connection](mcp.md#english) can be revoked across databases. Affected reviews expire. Giving access back does not revive revoked links or connections. Revocation cannot retrieve data already delivered.

## Revoke access when the catalog is unavailable

Open **Table and column permissions** for the protected database, open the role and select **Take its access away now**. Read what it will lose, then select **Yes, take all its access away**. To remove part of a saved list instead, select **Take away some columns only** and tick the columns to remove. Review how many stay, then select **Yes, take the ticked columns away**. Removing the last column takes all its access away.

This uses local records even during suspension and leaves a suspended database closed. Adding columns or turning **All tables and columns** into a list requires a fresh catalog. If the response is lost, select **Read the permissions again** before trying again.

## Before changing the schema or destination

1. **Before any DDL**, even adding a column, or changing the connection or the target of an environment variable, select **Suspend for everyone** at the end of the page, then **Yes, suspend it for everyone**. Verify that access is suspended even for admins before work begins. Suspension works without the catalog.
2. Coordinate the change with the database administrator. Check the server, database and meaning of each field against the change record. **A replacement table or column can have the same name and type** and pass metadata checks. A successful connection cannot establish identity. Keep the database suspended if unsure.
3. Once the updated connection settings and fresh catalog are in use, review **every role and what it sees**, including nothing, all tables and columns, and SQL. New columns stay out of the chosen ones. Choose changed columns again. Select **Keep the saved columns** only after verifying them.
4. Read the whole impact, tick both agreements and select **Save permissions and open the database**. With a restricted test account, check visible columns, the CSV export and denial of a dependent dashboard.

## Recovery

Before upgrading, back up the application database and keep the matching key and settings separately. Never open a migrated store with an older server. Restore in isolation from users, mail and live sources. Invalidate old sessions, public links and assistant permissions. Reapply account suspensions and revocations made since the backup. Verify protection, destinations, scopes and delivery settings before reopening, especially if the backup predates activation. See [installation and updates](install.md#10-updating).

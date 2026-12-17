# Choose which tables and columns a role can browse

[العربية](fields.md) · v2.11.0 release candidate

**Upgrading leaves protection off until an admin activates it for each connection.** First make sure you control schema and destination changes. Restrict any other connections or views exposing the same data. Defer activation if you cannot do both.

## Check the source

- Field permissions are available for MySQL and MariaDB connections only. PostgreSQL and SQLite cannot be activated.
- Selected browsing requires a server recognized as MySQL 8 or MariaDB 11, `lower_case_table_names=0` and `utf8mb4` for the client, connection and results. The current database name must exactly match the configured name.
- Choose ordinary columns in permanent InnoDB base tables. Views, hidden or generated columns and unverifiable definitions are excluded. Eligible types are `tinyint`, `int`, `bigint`, `decimal`, `double`, `bit`, `date`, `datetime`, `timestamp`, `varchar`, `text` and `longtext`. MySQL also supports `json`. MariaDB reports its JSON alias as `longtext`.

## Activate protection

1. Sign in as an admin. Go to **Settings → Data → Database connections** and select **Field permissions** beside the connection. Check the source name and status.
2. Open each non-admin role with a grant. Compare **Saved** with **Proposed**. On first activation you can keep or reduce existing access. Roles without grants stay at **No access**.
3. For browsing only, select **Browse selected columns**, then **Choose columns**. Find a table, open it and select at least one column. Use **Back to tables** to add another table. **Select all current columns** saves a fixed list. Each role can select up to 64 tables and 512 columns per source within a 64 KiB list.
4. For full access, select **All fields and query builder** and agree to include current and future tables and columns. Check **Also allow SQL editing** only if needed and available. Creating questions requires build permission in the folder. Choose **No access** for roles that do not need the source.
5. Select **Preview impact**. Check who gains or loses access and which deliveries stop. Use **Review next page** until you reach the end. If someone needs a total that will disappear, defer activation instead of granting access to every row for one figure.
6. Confirm both the impact review and your control over schema and connection changes. Select **Confirm activation** and check for **Field protection is on.** Later, edit only the affected roles, preview again and select **Save changes**. If the review conflicts or expires after ten minutes, check current permissions and restart the preview.

## What changes

- **Selected columns expose every row and the entire value, including JSON contents.** Users can browse one table at a time, search, sort, filter by equality and download CSV within the selection. They cannot follow relationships, use the query builder, write SQL, import drafts or connect an assistant on this source.
- Non-admins need folder access and all fields in **every protected source** used by a question or dashboard. A filter on a second source or a card’s detail query can hide the entire dashboard, including totals and downloads. Originals remain stored. Folder access alone cannot restore hidden items from Trash.
- Mijhar revokes public links for affected dashboards and blocks new ones while protection applies. Reports and alerts stop even for admins and even if a report omits the card. An entire [assistant connection](mcp.md#english) can be revoked across sources. Affected reviews expire. Reinstating a grant does not revive revoked links or connections. Revocation cannot retrieve data already delivered.

## Revoke access when the catalog is unavailable

Open **Field permissions** for the protected source. Choose **Revoke role access**, select the role, check the number of people and select **Confirm full revocation**. To remove part of a saved list instead, use **Choose specific columns to revoke**. Check the columns to remove, review how many will remain and confirm. Removing the last column revokes the entire grant.

Revocation uses local records even during suspension and leaves a suspended source closed. Adding columns or converting all fields to a list requires a fresh catalog. If the response is lost, select **Reload permissions** before trying again.

## Before changing the schema or destination

1. **Before any DDL**, even adding a column, or changing the connection or the target of an environment variable, select **Suspend source**, then **Confirm suspension for everyone**. Verify that access is suspended even for admins before work begins. Suspension works without the catalog.
2. Coordinate the change with the database administrator. Check the server, database and meaning of each field against the change record. **A replacement table or column can have the same name and type** and pass metadata checks. A successful connection cannot establish identity. Keep the source suspended if unsure.
3. Once the updated connection settings and fresh catalog are in use, review **every role and scope**, including no access, all fields and SQL editing. New columns stay out of selected lists. Select changed fields again. Choose **Use saved columns** only after verifying them.
4. Preview every page, acknowledge both conditions and select **Save permissions and reopen source**. With a restricted test account, check visible columns, the CSV export and denial of a dependent dashboard.

## Recovery

Before upgrading, back up the application database and keep the matching key and settings separately. Never open a migrated store with an older server. Restore in isolation from users, mail and live sources. Invalidate old sessions, public links and assistant permissions. Reapply account suspensions and revocations made since the backup. Verify protection, destinations, scopes and delivery settings before reopening, especially if the backup predates activation. See [installation and updates](install.md#10-updating).

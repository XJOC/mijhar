# Build a SQLite dashboard without uploading your database

[العربية](try-store.ar.md) · [Back to MijaScope](../README.md)

[Open the sales demo](https://mijascope.pages.dev/#demo) and look at the West region. Three orders came from just two buyers. Who ordered twice?

Use MijaScope to find out with two SQL queries. You'll create a local SQLite file with four sample orders, save a dashboard and reopen it. Your own database stays disconnected.

## Start a sample store

Use a macOS or Linux terminal with Python 3, Docker running locally and port `18080` free. Start in a writable directory. The name `mijascope-trial` must be available for both the folder and the container. The v2.12.2 app and image still use the name **Mijhar**.

Paste the block once. It creates `mijascope-trial/orders.db` and mounts only that file [read-only](https://docs.docker.com/engine/storage/bind-mounts/#use-a-read-only-bind-mount). Your account and dashboard live in a separate Docker volume.

```sh
(
  set -e
  python3 - <<'PY'
from pathlib import Path
import sqlite3

folder = Path("mijascope-trial")
folder.mkdir(mode=0o700)
store = folder / "orders.db"
db = sqlite3.connect(store)
with db:
    db.execute("""CREATE TABLE demo_orders (
        sold_on TEXT, region TEXT, city TEXT, channel TEXT,
        buyer TEXT, gross INTEGER, refund INTEGER, discount INTEGER
    )""")
    db.executemany("INSERT INTO demo_orders VALUES (?,?,?,?,?,?,?,?)", [
        ("2025-04-01", "West", "Jeddah", "Web",  "B1", 100, 10,  5),
        ("2025-04-02", "East", "Khobar", "Shop", "B2", 100,  0,  5),
        ("2025-04-03", "West", "Jeddah", "Shop", "B1", 150, 20, 10),
        ("2025-04-04", "West", "Taif",   "Web",  "B3", 100,  0,  0),
    ])
db.close()
store.chmod(0o444)
PY
  docker run -d --name mijascope-trial \
    -p 127.0.0.1:18080:8080 \
    -e PUBLIC_URL=http://localhost:18080 \
    --mount "type=bind,src=$PWD/mijascope-trial/orders.db,dst=/orders.db,readonly" \
    -e SALES_DB_FILE=sqlite:///orders.db \
    ghcr.io/xjoc/mijhar:v2.12.2
)
```

If `mijascope-trial` already exists, the block stops before writing any data. To resume an existing trial, see [Return to your dashboard](#return-to-your-dashboard). If Docker was off when the file was created, start Docker and run only the `docker run` lines from the same directory.

<details>
<summary>Already have the Linux executable? Run the trial without Docker</summary>

Start in the folder with the [extracted executable](deploy/install.md#4-install-the-binary-with-systemd). Run only the lines from `python3` through the line containing just `PY` above. Then run this block in the same folder.

```sh
(
  cd mijascope-trial || exit 1
  BIND_ADDR=127.0.0.1:18080 PUBLIC_URL=http://localhost:18080 \
    DATABASE_PATH="$PWD/mijhar.db" SALES_DB_FILE="sqlite://$PWD/orders.db" \
    ../mijhar
)
```

Leave the terminal open while you use the app. Keep the trial directory private. It holds the app database and key alongside the sample. Skip the Docker stop and removal commands below.

</details>

## Connect the sample

1. Open [localhost:18080](http://localhost:18080/) and create the local admin account. Use the exact address in the link.
2. Open [Database connections](http://localhost:18080/settings/databases). Enter **Store** for the name, `store` for the identifier and select **SQLite**.
3. Enter `SALES_DB_FILE` in the environment variable field. The command that started the app already supplied its value. Select **Add database**.
4. Under **All databases**, open **Store** and select **Test connection**. Wait for **Connection succeeded**.

## Build your first dashboard

1. On **Home**, choose **New project**, enter **Shop** and select **Create**. In **Shop**, choose **New → New dashboard**. Enter **Sales** and select **Create**.
2. From the empty dashboard, choose **New → SQL query**. Name it **West sales**, select **Store** and choose **Table** as the display type. Paste this query to focus on the western region.

```sql
SELECT COUNT(*) AS orders,
       COUNT(DISTINCT buyer) AS buyers,
       SUM(gross) AS sales_sar
FROM demo_orders
WHERE region = 'West'
```

3. Select **Run**. Check that the three orders in the West came from two buyers and totaled 350 SAR before discounts and refunds.

| orders | buyers | sales_sar |
| ---: | ---: | ---: |
| 3 | 2 | 350 |

4. Select **Save question**. On the saved question, choose **Add to a dashboard**, pick **Sales** and confirm with **Add to dashboard**. The dashboard opens on your new card. On a phone, swipe horizontally inside the table to see `sales_sar`.

## Who bought twice?

Choose **New → SQL query** again. Select **Store** and **Table**, then run this query. You can leave it unsaved.

```sql
SELECT buyer, channel, gross
FROM demo_orders
WHERE region = 'West'
ORDER BY buyer, sold_on
```

Buyer `B1` placed a 100 SAR order online and a 150 SAR order in the shop. Buyer `B3` placed one 100 SAR order online. The query adds all three order amounts with `SUM(gross)` and counts each buyer once with `COUNT(DISTINCT buyer)`. The fourth order came from the East, outside this filter.

## Return to your dashboard

If you used Docker, stop the trial with `docker stop mijascope-trial`. Keep the sample file in place and run `docker start mijascope-trial`. If you used the executable, press Ctrl+C to stop the server and repeat the startup command from the same folder.

Reopen [Home](http://localhost:18080/) and go to **Shop → Sales**. You should see the same three numbers.

## Check net sales

In the [demo](https://mijascope.pages.dev/#demo), keep **West** and **All channels** selected. Switch from **Gross** to **Net**. Sales drop from 350 to 305 SAR. Where did the 45 SAR go?

Run the first query again in a new SQL question with `SUM(gross - refund - discount) AS net_sar` in place of `SUM(gross) AS sales_sar`. The same three orders include 30 SAR in refunds and 15 SAR in discounts. The buyer count stays at two.

## Finish the trial

When you are finished and no longer need the trial account or dashboard, stop the trial and run `docker rm -v mijascope-trial`. This [deletes the trial container and its anonymous data volume](https://docs.docker.com/reference/cli/docker/container/rm/#volumes). The sample file stays on your computer.

For your own data, follow the [installation guide](deploy/install.md). The [six analytics exercises](analytics.md) use the same four orders with MySQL or MariaDB and include the visual builder.

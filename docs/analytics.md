# Mijhar 2.12.0 · Six tasks with four orders

[العربية](analytics.ar.md) · [Quick start](../README.md#quick-start) · [Sharing and revocation](#sharing-and-revocation)

## Set up the example

Prepare a `demo_orders` base table outside Mijhar in an isolated MySQL or MariaDB database. Each generated row represents one order. Use `DATE` for `sold_on`, `VARCHAR` for the next four columns and `DECIMAL(10,2)` for the three amounts in riyals. Discounts apply only to retained sales.

```csv
sold_on,region,city,channel,buyer,gross,refund,discount
2025-04-01,West,Jeddah,Web,B1,100,10,5
2025-04-02,East,Khobar,Shop,B2,100,0,5
2025-04-03,West,Jeddah,Shop,B1,150,20,10
2025-04-04,West,Taif,Web,B3,100,0,0
```

Connect with a read-only account. On desktop, create private **Orders** and **Details** dashboards in one project. Use **Edit** for filters and **Add card → Query card** to build directly on a dashboard.

- Authors need folder build access and **Builder** on the database. For task 1, use **With SQL** and a test dashboard with no protected sources. Keep existing protections in place.
- Only the built-in administrator can approve or withdraw models and publish metrics.

## 1. Limit cities by region

1. In **Orders → Edit → Dashboard filters**, add `region` and `city`. For each, choose **Text**, **One value** and **From a query**. Enter one query per filter on the same connection, in this order.

   ```sql
   SELECT DISTINCT region FROM demo_orders WHERE region IS NOT NULL ORDER BY region
   ```

   ```sql
   SELECT DISTINCT city FROM demo_orders WHERE city IS NOT NULL ORDER BY city
   ```

2. For `city`, set **Limit options by** to `region` and **Save filters**. Use one pair per dashboard, from the same table, without extra conditions or variables.
3. Build a **Bars** card counting orders by `city`. Add two builder conditions binding `region` and `city` to their matching filters. Save. Linking lists alone leaves card conditions unchanged.
4. Pick `West` then `Jeddah` for **2 orders**. Switch to `East`. The city clears and only `Khobar` is available.

Retry failed requests. A truncated list cannot confirm even a visible choice. Keep each list within 1,000 rows and 256 KiB, or the project's tighter limits.

## 2. Open another dashboard from a bar

1. In **Details**, add an independent text filter `delivery_city`. Save a table card with a condition binding `city` to that filter.
2. Edit the bar chart on **Orders**. Run the preview and select `city` as the category. Under **Clicking marks**, allow clicks, choose **Details** as **Destination in this project** and send `city` to `delivery_city`. Save.
3. Select `West` and click the `Jeddah` bar. Check the value, then choose **Open dashboard Details**. Expect **2 rows**. Choose **Back to the source dashboard** to restore the filters and tab.

Only the raw category and explicitly mapped, applied filters carry over. Match filter types and single or multiple selection. Unmapped filters keep their defaults. Missing or rejected mapped values block navigation. Both dashboards require read access. Public views omit this action.

## 3. Compare two complete days with the previous two

1. On a new private **Sales** dashboard, add two single-value date filters without lists, `start_day` and `end_day`. On the first, set **Completes a period with** to `end_day`. Save.
2. Build a card directly from `demo_orders`. Sum `gross` and group `sold_on` by **Day**. In **Sort and limit**, remove the ascending sort the builder adds. Leave out joins, limits, extra calculations and other date conditions.
3. Choose **KPI → A time series → Compare totals for complete days**. Select UTC and **Previous period**. Set **Source coverage** to `2025-04-01` through `2025-04-04`, inclusive. Save and select April 3–4, 2025 on the dashboard.
4. Expect **250** against **200** for April 1–2. The difference is **+50**, or **+25%** of the absolute baseline. Both periods use the same non-date conditions.

Choose up to 800 days. Only days finished in UTC or Riyadh time count. Both periods must fit the coverage. A custom baseline must end before the selection. **Last year** excludes unmatched February 29 dates.

A missing current day hides the total. A missing baseline day leaves only the current total. A zero baseline hides only the percentage.

## 4. Count buyers across channels

1. Start a new builder question on `demo_orders` with no joins, calculated columns, sorting or limit. Count distinct `buyer` values and sum `gross`. Break down by `region`, `city`, then `channel`.
2. Choose **Pivot table → Show rows in levels**. Keep both totals visible and select the distinct count as the default. Run the question and expand `West`.
3. Expect **2 buyers** for Web and **1** for Shop, but **2** across both. Buyer `B1` used both channels. Switch to the sum to see **350** for West and **450** overall.

The last breakdown supplies columns. Use 2–3 row levels, up to 500 rows including parents, 24 columns before totals and 1–4 measures (sum, count, average or distinct count). The pivot groups by raw column values, with no date grouping. The database calculates each total from its own records. A dash means no value. Narrow the scope if results are truncated.

This table can be downloaded but not copied. The file holds every level with its totals: `__level` is 0 for the whole scope and grows by one with each level, and `__all` is 1 for the total across columns. Before you sum a column in a spreadsheet, keep only the rows where `__all` is 0 and `__level` is the highest.

## 5. Approve an orders model and use it

1. As administrator, choose **New → Question**. Save a standalone builder question returning `city`, `sold_on`, `gross`, `refund` and `discount` from `demo_orders`. Omit handwritten SQL, computed columns, filter variables and row details.
2. Open the saved question and choose **Set up a model**. Name and describe the model. Specify “one row per order”. Label and describe each field. Use a dimension for `city`, a date for `sold_on` and money in riyals for the amounts.
3. Choose **Review model and sample**. Check the sample (up to 10 rows) and affected uses, then **Publish to catalog**.
4. With build access in the source and destination folders, start a new question on the same database. In the table picker, choose **From the model catalog** and select the model. Choose **New question**, name it, sum `gross` and set **Filter by** to `city` equal to `Jeddah`. Choose **Save question** to see **250**.

Model questions follow the approved fields. They support a row count or a sum of one quantity or money field, with one optional equality condition. Save and run them in the catalog only.

## 6. Review a shared net sales metric

1. As administrator, open **Shared metrics → Create metric** on the model. Name it **Net sales**. Choose `gross` for gross amount and `refund` for returns. Leave discounts off. Select **Preview metric**, then **Publish metric**. Use distinct fields in one unit, all riyals or all halalas.
2. As an author, choose **Add to dashboard**. Select a private dashboard, a tab if needed and a title. Keep **All time** and **All branches**. Choose **Add card and open dashboard**. Repeat on another private dashboard with the fixed branch condition `city = Jeddah`. To follow a dashboard period, bind `sold_on` to its date pair.
3. As administrator, edit the metric, select `discount` and choose **Preview the impact of discounts**. Mijhar applies each card’s branch and default period, then subtracts total returns and discounts from gross sales. Check the amounts in riyals.

   | Scope | Published | Proposed | Difference |
   | --- | ---: | ---: | ---: |
   | All cities | 420 | 400 | −20 |
   | Jeddah | 220 | 205 | −15 |

Choose **Cancel preview** to keep the original or **Publish changes to all cards** to update every use. Each card keeps its scope. The review expires after 10 minutes. If any card cannot be verified, publication stops. Never treat missing amounts or an empty result as zero.

## Sharing and revocation

- Use dashboards without public links, alerts or scheduled reports for linked filters, period comparisons and shared metrics. Paused alerts and reports still count. Comparison and metric cards require sign-in and exclude downloads and detail rows. A dashboard holding one of these cards has no whole-dashboard Excel or YAML download. Download its other cards one by one. Multi-level pivots show grouped cells only and exclude alerts and scheduled reports.
- A link or metric grants no SQL or source access. Non-admin viewers need folder access and **all tables and columns** of every protected database used by the dashboard. [Browsing chosen columns](deploy/fields-en.md) is not enough. Removing a role’s destination access blocks that jump for its members even from an old link.
- If a field disappears, affected calculations stop. An administrator must map a replacement with the same meaning and unit, open the sample and approve the new link.
- To test withdrawal on the example model, choose **Review model → Withdraw model → Confirm withdrawal**. Dependent questions and metrics stop for everyone. Restoring model approval alone does not republish withdrawn metrics.
- Changing a database connection, including its password alone, or deactivating it withdraws all of its models. Afterwards, approve each model again, then republish its metrics.

# Daily Insurance Report

[Open the dashboard](./index.html) · [Oracle pipeline](#from-oracle-to-the-dashboard) · [Demo build](#how-the-data-is-built) · [Publish on GitHub Pages](#publish-on-github-pages)

This is a demo of a daily insurance reporting pipeline built with synthetic data. It shows how a reporting team can turn policy transactions into a dashboard, check the totals and share the results offline.

Start with monthly commission, then drill down to see which products and transactions drove the change.

The demo covers January through June 2025. It contains **1,991 simulated transactions** across four fictional insurers, 11 products and 12 branches. Every policy number is `****`. There are no customer records, live connections or credentials in the project.

## Create the report on Windows

Double-click **Create_Report.cmd** in the project folder to rebuild the synthetic report and open it in your default browser. The launcher uses Python 3.10 or later. It runs [build.py](./build.py) and writes `index.html` next to the launcher.

To view the included report immediately, open `index.html` directly.

## Explore the report

The report works offline.

1. Open **Total Dashboard** and select a month on the commission chart. Pick an insurer to see its product mix and sales channels.
2. Open **Timeline** for monthly premiums. Select a month and choose **View daily totals** to explore individual reporting days. The **Daily** shortcut starts with the last 14 reporting days.
3. Open **Daily comparison** to see how the last reporting period compares with the previous one.
4. Use **Performance analysis** to narrow the results by product, region, branch or channel. Open **Policy details** to inspect the matching rows or download a CSV.
5. Use **Sharing summary** for a PNG or a printable PDF. The summary covers the full reporting period.

## From Oracle to the dashboard

The reporting job answers two questions. What changed since the last reporting day? How does that movement fit into the year so far? The first question needs daily detail. The second needs a wider set of transactions and an independent set of totals.

The [Oracle example](./oracle/extract.py) shows how the job plans the dates, binds parameters and reads the queries in one read-only transaction. The SQL uses fictional tables and descriptive status names. The public dashboard runs entirely on synthetic data through [build.py](./build.py).

```mermaid
flowchart TD
    A["Choose the report date"] --> B["Oracle read-only transaction"]
    B --> C["Daily detail: current and previous periods"]
    B --> D["Year-to-date control totals"]
    B --> E["Monthly breakdown by product, branch and business type"]
    B --> F["Branch directory and fallback USD rates"]
    G["Daily exchange-rate bulletin"] --> H["Convert amounts to TRY"]
    F --> H
    C --> H
    D --> H
    E --> H
    H --> I["Reconcile monthly and year-to-date totals"]
    I -->|Mismatch| J["Stop and investigate"]
    I -->|Match| K["Update daily history and prepare summaries"]
    K --> L["Publish one offline HTML report"]
    classDef output fill:#163c61,stroke:#163c61,color:#ffffff
    class B,L output
```

### What each query does

| SQL | Purpose |
| --- | --- |
| [Shared movement rules](./oracle/sql/policy_movements.sql) | Filter the date range, join product and insurer names, reverse cancellations and calculate the net policy count. |
| [Daily detail](./oracle/sql/daily.sql) | Compare the current and previous reporting windows. Keep the first endorsement only and return a masked policy number. |
| [Year to date](./oracle/sql/cumulative.sql) | Calculate control totals by insurer, product and currency across all eligible endorsements. |
| [Monthly dashboard](./oracle/sql/monthly.sql) | Group sales by month, product, branch, channel and new business or renewal. The result contains no policy identifiers. |
| [Branch directory](./oracle/sql/branches.sql) | Match each branch to the region valid at the reporting cutoff. |
| [USD rate](./oracle/sql/usd_rate.sql) | Find the latest available rate on or before the reporting day when the daily bulletin is missing. |

For Monday, June 30, the detail query covers June 27 through June 30. Friday is the baseline. Saturday through Monday form the current period. All three sales queries use an exclusive upper bound of July 1 at midnight, so late transactions on June 30 are included.

The daily report uses the exchange rate for each transaction day. The annual views use the cutoff rate. The monthly breakdown is checked against the year-to-date query by insurer and product before publication. The daily archive replaces the affected dates on a rerun, which keeps the same day from being counted twice.

## How the data is built

[build.py](./build.py) runs the entire pipeline with the Python standard library.

```mermaid
flowchart TD
    A["Fixed seed and fictional product catalog"] --> B["Generate 1,991 masked transactions"]
    B --> C["Group by day, month and year to date"]
    C --> D{"All policy numbers masked and all seven totals reconciled?"}
    D -->|No| E["Stop and report the mismatch"]
    D -->|Yes| F["Serialize the report data as JSON"]
    G["HTML template, CSS and JavaScript"] --> H["Build index.html"]
    F --> H
    H --> I["Open the dashboard offline or on GitHub Pages"]
    classDef input fill:#e5f4f1,stroke:#007f79,color:#143c3a
    classDef output fill:#163c61,stroke:#163c61,color:#ffffff
    class A,G input
    class H,I output
```


1. **Generate transactions.** A fixed random seed makes each run reproducible. The generator creates one sale per product per calendar day. It chooses a branch, a channel, a premium and a renewal flag. The policy number starts out masked.
2. **Calculate amounts.** The demo uses a flat 10% commission. Values are stored as integer kuruş and displayed in Turkish lira (TRY). A premium of 1,250 TRY becomes 125,000 kuruş in the JSON and earns 125 TRY in commission.
3. **Group the rows.** The pipeline builds daily history, year-to-date totals and monthly breakdowns by insurer, product, region, channel and business type. Each view comes from the same transactions.
4. **Check the totals.** The builder compares premium, gross premium, commission and policy count across all seven views. It also checks every policy number.
5. **Package the dashboard.** The builder inserts the JSON, CSS and JavaScript into the HTML template. The browser reads the embedded data and recalculates the visible results as you change filters.

### Why Monday looks different

The June 30 report includes Saturday, June 28 and Sunday, June 29. It compares those three days with Friday, June 27. The daily comparison uses the full period total. The executive summary also shows the daily average so you can compare periods of different lengths.

## Rebuild and verify

Use Python 3.10 or later from the repository root.

```bash
python build.py
python build.py --check
```

The first command writes `index.html`. The second rebuilds the page in memory and checks every byte against the saved file. It catches stale output and changes to the embedded data without overwriting the file.

For this sample, the expected totals are **913,706.70 TRY** in premium and **91,370.67 TRY** in commission across **1,991 policies**.

### Try a different report date

The demo and the Oracle example share the same [date planner](./oracle/extract.py). Try a Monday to see how the weekend rolls into the daily report.

```bash
python build.py --report-date 2025-05-12
python build.py --report-date 2025-05-12 --check
```

This writes `reports/report-2025-05-12.html` with May 10–12 as the current period and May 9 as the baseline. The default `index.html` stays in place. Choose a weekday from January 2 through June 30, 2025. The first day of the sample has no prior period.

## Project files

| File | Purpose |
| --- | --- |
| [oracle/](./oracle/) | Reference extraction code and SQL examples using fictional names |
| [Create_Report.cmd](./Create_Report.cmd) | Rebuild and open the report on Windows |
| [build.py](./build.py) | Run the stages in order and write the report |
| [pipeline/source.py](./pipeline/source.py) | Generate masked transactions from a fixed seed |
| [pipeline/validation.py](./pipeline/validation.py) | Check dates, duplicates, masking and totals by insurer and product |
| [pipeline/summary.py](./pipeline/summary.py) | Build daily, historical, year-to-date and monthly views |
| [pipeline/render.py](./pipeline/render.py) | Embed the data and browser assets into the HTML template |
| [src/report.html](./src/report.html) | Page layout and placeholders |
| [src/report.css](./src/report.css) | Screen and print styles |
| [src/report.js](./src/report.js) | Filters, charts, navigation and exports |
| [index.html](./index.html) | Generated, self-contained dashboard |

Edit the source files and run the builder again before committing. The browser reads the JSON inside the generated HTML. That embedded data accounts for most of the file size. Keep the generated page in the repository so visitors can open it directly.

## Publish on GitHub Pages

1. Create a repository and upload the contents of this folder, including `pipeline/`, `oracle/` and `src/`.
2. In **Settings → Pages**, choose **Deploy from a branch**.
3. Select **main** and **/ (root)**, then save.
4. Open the address shown in Pages once deployment finishes.

The published page includes its data in the HTML. Anyone who can open the page can read that data, so keep the public build synthetic.

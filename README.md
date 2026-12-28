# Daily Insurance Report

[Open the dashboard](./index.html) · [Oracle pipeline](#from-oracle-to-the-dashboard) · [Demo build](#how-the-data-is-built)

This is a demo of a daily insurance reporting pipeline. It takes policy transactions, checks that the totals agree and puts everything into a single HTML dashboard you can share and open offline. All of the data is synthetic.

The dashboard opens on monthly commission. From there you can drill down to the products and transactions behind a change.

The sample covers January through June 2025, with 1,991 simulated transactions across four fictional insurers, 11 products and 12 branches. Every policy number is `****`, and the project contains no customer records, live connections or credentials.

## Create the report on Windows

You need Python 3.10 or later. Double-click **Create_Report.cmd** in the project folder: it runs [build.py](./build.py), writes `index.html` to the same folder and opens the report in your default browser.

If you only want to look at the report, a built copy is already included. Just open `index.html`.

## Explore the report

1. Open **Total Dashboard** and select a month on the commission chart. Pick an insurer to see its product mix and sales channels.
2. Open **Timeline** for monthly premiums. Select a month and choose **View daily totals** to explore individual reporting days. The **Daily** shortcut takes you straight to the last 14 reporting days.
3. Open **Daily comparison** to see the last reporting period next to the one before it.
4. Use **Performance analysis** to narrow the results by product, region, branch or channel. Open **Policy details** to inspect the matching rows or download a CSV.
5. Use **Sharing summary** to get a PNG or a printable PDF. It always covers the full reporting period.

## From Oracle to the dashboard

The reporting job has to show what changed since the last reporting day and how that fits into the year so far. Daily detail is enough for the first part. The second needs a wider set of transactions, plus a separate set of totals to check them against.

The [Oracle example](./oracle/extract.py) shows how the job plans the dates, binds parameters and reads the queries in one read-only transaction. It is there for reference: the table names are fictional and the status names are descriptive. The public dashboard never touches Oracle and gets all its data from [build.py](./build.py).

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

Take Monday, June 30. The detail query covers June 27 through June 30, with Friday as the baseline and Saturday through Monday as the current period. All three sales queries include everything before 00:00 on July 1, so transactions entered late on June 30 still count.

The daily report converts each transaction at that day's exchange rate, while the annual views use the rate at the cutoff. Before anything is published, the job checks the monthly breakdown against the year-to-date query by insurer and product. If you rerun it, the daily archive replaces the affected dates, so no day is counted twice.

## How the data is built

[build.py](./build.py) runs the whole pipeline using only the Python standard library.

```mermaid
flowchart TD
    A["Fixed seed and fictional product catalog"] --> B["Generate 1,991 masked transactions"]
    B --> C["Group by day, month and year to date"]
    C --> D{"All policy numbers masked and all seven totals reconciled?"}
    D -->|No| E["Stop and report the mismatch"]
    D -->|Yes| F["Serialize the report data as JSON"]
    G["HTML template, CSS and JavaScript"] --> H["Build index.html"]
    F --> H
    H --> I["Open the dashboard offline"]
    classDef input fill:#e5f4f1,stroke:#007f79,color:#143c3a
    classDef output fill:#163c61,stroke:#163c61,color:#ffffff
    class A,G input
    class H,I output
```


1. Generate the transactions. There is one sale per product per calendar day, each with a branch, channel, premium and renewal flag. The random seed is fixed, so every run gives the same data. Policy numbers are masked from the start.
2. Calculate the amounts. Commission is a flat 10%. Amounts are stored as integer kuruş and shown in Turkish lira (TRY), so a premium of 1,250 TRY is 125,000 kuruş in the JSON and earns 125 TRY in commission.
3. Group the rows. The same transactions feed the daily history, the year-to-date totals and the monthly breakdowns by insurer, product, region, channel and business type.
4. Check the totals. Premium, gross premium, commission and policy count have to match across all seven views, and every policy number has to be masked. If not, the build stops.
5. Package the dashboard. The JSON, CSS and JavaScript go into the HTML template. When you change a filter, the browser recalculates the results from that embedded data.

### Why Monday looks different

Monday's report also covers the weekend. The June 30 report adds up Saturday, Sunday and Monday (June 28 to 30) and compares them with a single day, Friday, June 27. The daily comparison shows the full three-day total, so the executive summary includes a daily average as well to make the two periods easier to compare.

## Rebuild and verify

Run these from the repository root with Python 3.10 or later.

```bash
python build.py
python build.py --check
```

The first command writes `index.html`. The second rebuilds the page in memory and compares it byte for byte with the saved file. It leaves the file alone but tells you if it is out of date or if someone has changed the embedded data.

You should get 913,706.70 TRY in premium and 91,370.67 TRY in commission across 1,991 policies.

### Try a different report date

The demo and the Oracle example share the same [date planner](./oracle/extract.py). Pick a Monday to see the weekend included in the daily report.

```bash
python build.py --report-date 2025-05-12
python build.py --report-date 2025-05-12 --check
```

This writes `reports/report-2025-05-12.html`, with May 10 to 12 as the current period and May 9 as the baseline. Your `index.html` is not changed. The date has to be a weekday from January 2 through June 30, 2025. January 1 won't work because there is no earlier day to compare it with.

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

Make changes in the source files, not in `index.html`, and rebuild before you commit. The generated page is large because the report's JSON is embedded in it. Keep it in the repository anyway so visitors can open the report without building it.

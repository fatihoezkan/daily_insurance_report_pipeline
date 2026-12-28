"""Build the offline report from a fixed, synthetic dataset."""

import argparse
import json
from datetime import date, timedelta
from pathlib import Path
from random import Random

ROOT = Path(__file__).resolve().parent
CATALOG = [
    ("Cedar Life", "hayat", ["Credit Life", "Term Life", "Annuity"]),
    ("Blue River Insurance", "elementer", ["Home", "Motor", "Travel", "Health"]),
    ("Juniper Mutual", "katilim", ["Property", "Accident"]),
    ("Aspen Life", "katilim", ["Savings", "Retirement"]),
]
METRICS = ("premium", "gross", "commission", "count")
START = date(2025, 1, 1)
END = date(2025, 6, 30)


def generate_policies(days):
    """Use integer kuruş throughout. The dashboard displays amounts in TRY."""
    rng = Random(66)
    for day in days:
        for company, _, products in CATALOG:
            for product in products:
                branch = rng.randrange(12)
                code = f"B{branch + 1:02}"
                region = ["North", "South", "East", "West"][branch // 3]
                premium = rng.randrange(100, 9000) * 10
                renewal = rng.randrange(2)
                yield dict(
                    company=company, product=product, id=product,
                    branch=code, branchCode=code, branchName="Branch " + code,
                    sourceBranchCode=code, region=region, regionCode=region,
                    channel=rng.choice(["Branch", "Digital", "Call center"]),
                    date=day, renewal=renewal, renewalSequence=renewal,
                    policy="****", active="1", count=1, premium=premium,
                    gross=premium, commission=premium // 10,
                )


def aggregate(rows, keys):
    groups = {}
    for row in rows:
        key = tuple(row[field] for field in keys)
        if key not in groups:
            groups[key] = dict(zip(keys, key))
            groups[key].update(dict.fromkeys(METRICS, 0))
        for metric in METRICS:
            groups[key][metric] += row[metric]
    return list(groups.values())


def monthly_views(policies, days):
    rows = [
        dict(row, month=row["date"][:7], business="renewal" if row["renewal"] else "new")
        for row in policies
    ]
    views = dict(start=days[0], end=days[-1], version=1, validated=True,
                 mappingAsOf=days[-1], fx=[])
    views["monthly"] = aggregate(rows, ["month", "company"])
    for table, field in [
        ("products", "product"), ("regions", "region"),
        ("channels", "channel"), ("business", "business"),
    ]:
        views[table] = aggregate(rows, ["month", "company", field])
        for group in views[table]:
            group["name"] = group[field]
            if field == "region":
                group.update(kind="region", key=group[field])
            if field == "product":
                group["id"] = group[field]
    return views


def build_data():
    days = [str(START + timedelta(i)) for i in range((END - START).days + 1)]
    policies = list(generate_policies(days))
    dimensions = [
        "company", "product", "id", "branch", "branchCode", "branchName",
        "region", "regionCode", "channel", "sourceBranchCode", "renewal",
    ]
    daily = aggregate(policies, dimensions + ["date"])
    # The Monday report covers Saturday through Monday. Friday is the baseline.
    period = dict(start=days[-3], end=days[-1], days=3)
    comparison = dict(
        current=period, previous=dict(start=days[-4], end=days[-4]),
        cumulativeStart=days[0], cumulativeEnd=days[-1],
    )
    meta = dict(
        created="2025-07-01T09:00:00", latest=days[-1], period=period,
        comparison=comparison, detailDates=days, legacyNotes={}, legacyDates=[],
    )
    layout = [
        dict(name=name, series=series, otherLabel="Other products",
             rows=[dict(label=product, ids=[product]) for product in products])
        for name, series, products in CATALOG
    ]
    return dict(
        policies=policies, history=[r for r in daily if r["date"] < period["start"]],
        daily=[r for r in daily if r["date"] >= period["start"]],
        cumulative=aggregate(policies, dimensions), meta=meta,
        totalDashboard=monthly_views(policies, days),
        overviewLayout=dict(companies=layout), benchmarks=[],
    )


def validate(data):
    policies = data["policies"]
    if not policies or any(row["policy"] != "****" for row in policies):
        raise ValueError("Every policy number must be masked.")
    tables = {
        "daily and historical": data["history"] + data["daily"],
        "year to date": data["cumulative"],
    }
    for name in ("monthly", "products", "regions", "channels", "business"):
        tables[name] = data["totalDashboard"][name]
    for metric in METRICS:
        expected = sum(row[metric] for row in policies)
        for name, rows in tables.items():
            if sum(row[metric] for row in rows) != expected:
                raise ValueError(f"Totals differ for {metric} in {name}.")


def render(data):
    source = ROOT / "src"
    template = (source / "report.html").read_text(encoding="utf-8")
    parts = {
        "STYLES": (source / "report.css").read_text(encoding="utf-8"),
        "DATA": json.dumps(data, separators=(",", ":")).replace("<", "\\u003c"),
        "SCRIPT": (source / "report.js").read_text(encoding="utf-8"),
    }
    for key, value in parts.items():
        marker = "{{" + key + "}}"
        if template.count(marker) != 1:
            raise ValueError(f"Expected exactly one {marker} in the template.")
        template = template.replace(marker, value)
    return template.encode("utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Verify index.html without writing.")
    args = parser.parse_args()
    data = build_data()
    validate(data)
    output = ROOT / "index.html"
    page = render(data)
    if args.check:
        if output.read_bytes() != page:
            raise SystemExit("index.html differs from the generated report. Run python build.py.")
        print("Verified: index.html matches the synthetic build byte for byte.")
    else:
        output.write_bytes(page)
        print("Built index.html")
    print(f"Checked {len(data['policies']):,} masked policies and seven sets of totals.")


if __name__ == "__main__":
    main()

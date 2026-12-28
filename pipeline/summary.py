"""Group transactions into the views consumed by the dashboard."""

from datetime import timedelta

from .source import CATALOG

METRICS = ("premium", "gross", "commission", "count")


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


def summarize(policies, days, periods):
    dimensions = [
        "company", "product", "id", "branch", "branchCode", "branchName",
        "region", "regionCode", "channel", "sourceBranchCode", "renewal",
    ]
    daily = aggregate(policies, dimensions + ["date"])
    start, end = periods["current"]
    previous_start, previous_end = periods["previous"]
    period = dict(start=str(start), end=str(end), days=(end - start).days + 1)
    comparison = dict(
        current=period, previous=dict(start=str(previous_start), end=str(previous_end)),
        cumulativeStart=days[0], cumulativeEnd=days[-1],
    )
    meta = dict(
        created=str(end + timedelta(days=1)) + "T09:00:00", latest=days[-1], period=period,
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

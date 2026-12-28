"""Reject unmasked records, invalid transactions and inconsistent totals."""

from .source import CATALOG
from .summary import METRICS


def validate_policies(policies, days):
    products = {(name, product) for name, _, items in CATALOG for product in items}
    dates = set(days)
    seen = set()
    for row in policies:
        if row["policy"] != "****":
            raise ValueError("Every policy number must be masked.")
        identity = (row["company"], row["product"])
        if row["date"] not in dates or identity not in products:
            raise ValueError("Transaction is outside the synthetic catalog or date range.")
        key = (row["date"], *identity)
        if key in seen:
            raise ValueError("Duplicate synthetic sale for a product and date.")
        seen.add(key)
        if any(type(row[field]) is not int for field in METRICS):
            raise ValueError("Expected integer amounts and counts.")
    if len(seen) != len(products) * len(days):
        raise ValueError("Missing synthetic transactions.")


def product_totals(rows):
    totals = {}
    for row in rows:
        key = (row["company"], row["product"])
        amounts = totals.setdefault(key, dict.fromkeys(METRICS, 0))
        for field in METRICS:
            amounts[field] += row[field]
    return totals


def reconcile(data):
    policies = data["policies"]
    expected_products = product_totals(policies)
    for name, rows in [
        ("year to date", data["cumulative"]),
        ("monthly products", data["totalDashboard"]["products"]),
    ]:
        if product_totals(rows) != expected_products:
            raise ValueError(f"Insurer or product totals differ in {name}.")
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

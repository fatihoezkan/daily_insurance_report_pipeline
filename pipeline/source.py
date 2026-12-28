"""Create a reproducible ledger without customer or policy identifiers."""

from datetime import date
from random import Random

CATALOG = [
    ("Cedar Life", "hayat", ["Credit Life", "Term Life", "Annuity"]),
    ("Blue River Insurance", "elementer", ["Home", "Motor", "Travel", "Health"]),
    ("Juniper Mutual", "katilim", ["Property", "Accident"]),
    ("Aspen Life", "katilim", ["Savings", "Retirement"]),
]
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

"""Reference Oracle extraction using fictional schema names.

The caller owns a dedicated, idle python-oracledb connection. No connection
settings or customer identifiers are stored in this repository.
"""

from datetime import date, datetime, time, timedelta
from pathlib import Path

SQL = Path(__file__).resolve().parent / "sql"
DAY = timedelta(days=1)


def window(end):
    start = end - 2 * DAY if end.weekday() == 0 else end
    return start, end


def plan(report_date):
    """The input is the last reporting day, not the date the job starts."""
    if report_date.weekday() >= 5:
        raise ValueError("Choose a weekday. Monday includes Saturday and Sunday.")
    previous = report_date - DAY
    while previous.weekday() >= 5:
        previous -= DAY
    return {
        "current": window(report_date),
        "previous": window(previous),
        "year_to_date": (report_date.replace(month=1, day=1), report_date),
    }


def midnight(day):
    return datetime.combine(day, time.min)


def query(cursor, name, binds):
    statement = (SQL / (name + ".sql")).read_text(encoding="utf-8")
    if name in ("daily", "cumulative", "monthly"):
        statement = (SQL / "policy_movements.sql").read_text(encoding="utf-8") + statement
    cursor.execute(statement, binds)
    columns = [column[0].lower() for column in cursor.description]
    return [dict(zip(columns, row)) for row in cursor]


def extract(connection, report_date: date, missing_rate_dates=()):
    """Read one consistent snapshot. Return in-memory results, never a raw export."""
    periods = plan(report_date)
    cutoff = midnight(report_date + DAY)
    year = {"start_date": midnight(periods["year_to_date"][0]), "end_exclusive": cutoff}
    detail = dict(year, start_date=midnight(periods["previous"][0]), as_of_date=cutoff)
    with connection.cursor() as cursor:
        cursor.arraysize = 1000
        cursor.execute("SET TRANSACTION READ ONLY")
        try:
            return {
                "periods": periods,
                "daily": query(cursor, "daily", detail),
                "cumulative": query(cursor, "cumulative", year),
                "monthly": query(cursor, "monthly", year),
                "branches": query(cursor, "branches", {"end_exclusive": cutoff}),
                "fallback_rates": {
                    day: query(cursor, "usd_rate", {"report_date": midnight(day)})
                    for day in sorted(set(missing_rate_dates))
                },
            }
        finally:
            connection.rollback()

"""Run the synthetic insurance pipeline and publish an offline HTML report."""

import argparse
from datetime import date, timedelta
from pathlib import Path

from oracle.extract import plan
from pipeline.render import render
from pipeline.source import END, START, generate_policies
from pipeline.summary import summarize
from pipeline.validation import reconcile, validate_policies

ROOT = Path(__file__).resolve().parent


def build_data(report_date=END):
    if not START <= report_date <= END:
        raise ValueError(f"Select a date between {START} and {END}.")
    periods = plan(report_date)
    if periods["previous"][0] < START:
        raise ValueError("Select a day with a full previous period in the demo.")
    days = [str(START + timedelta(days=i)) for i in range((report_date - START).days + 1)]
    policies = list(generate_policies(days))
    validate_policies(policies, days)
    data = summarize(policies, days, periods)
    reconcile(data)
    return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Verify the saved report without writing.")
    parser.add_argument("--report-date", type=date.fromisoformat, default=END,
                        help="Weekday within the synthetic dataset (YYYY-MM-DD).")
    args = parser.parse_args()
    try:
        data = build_data(args.report_date)
    except ValueError as exc:
        parser.error(str(exc))
    output = ROOT / "index.html"
    if args.report_date != END:
        output = ROOT / "reports" / f"report-{args.report_date}.html"
    page = render(data)
    if args.check:
        if not output.exists() or output.read_bytes() != page:
            raise SystemExit(f"{output.name} differs from the generated report. Rebuild it first.")
        print(f"Verified: {output.name} matches the synthetic build byte for byte.")
    else:
        output.parent.mkdir(exist_ok=True)
        output.write_bytes(page)
        print(f"Built {output.name}")
    print(f"Checked {len(data['policies']):,} masked policies and seven sets of totals.")


if __name__ == "__main__":
    main()

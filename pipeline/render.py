"""Embed the validated JSON and browser assets in a single offline report."""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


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

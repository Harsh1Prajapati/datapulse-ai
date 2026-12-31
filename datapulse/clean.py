"""Repairs what can be repaired without guessing, and says what was done."""

import csv
import io

from .report import spelling
from .table import Table


def clean(table: Table) -> tuple[str, list[dict]]:
    """The repaired CSV, and how many cells or rows each repair changed."""
    done = {"Missing values written in one way (an empty cell)": 0, "Extra spaces removed and spellings made the same": 0,
            "Numbers without signs and commas": 0, "Dates as year-month-day": 0}
    missing, spelled, numbers, dates = done
    columns = []
    for column in table.columns:
        swaps = spelling(column) if column.kind in ("category", "text", "yes or no") else {}
        cells = []
        for raw, value, gone in zip(column.raw, column.values, column.missing, strict=True):
            if gone:
                new, repair = "", missing
            elif value is None or column.kind == "id":  # An odd value stays: a person has to decide.
                new, repair = raw.strip(), spelled
            elif column.kind == "number":
                new, repair = repr(value).removesuffix(".0") if abs(value) < 1e15 else raw.strip(), numbers
                if raw.strip().endswith("%"):
                    new = raw.strip()
            elif column.kind == "date":
                new, repair = value.isoformat() + time_of(raw), dates
            else:
                new, repair = swaps.get(value, value), spelled
            done[repair] += new != raw
            cells.append(new)
        columns.append(cells)

    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\r\n")
    writer.writerow(column.name for column in table.columns)
    seen = set()
    for row in zip(*columns, strict=True):
        if row not in seen:
            writer.writerow(row)
        seen.add(row)
    changes = [{"what": what, "count": n} for what, n in done.items() if n]
    if copies := table.rows - len(seen):
        changes.append({"what": "Repeated rows removed", "count": copies})
    return out.getvalue(), changes


def time_of(raw: str) -> str:
    """The clock time of a date such as 2026-04-03 10:15, so that it is not lost."""
    _, _, time = raw.strip().replace("T", " ").partition(" ")
    return f" {time}" if ":" in time else ""

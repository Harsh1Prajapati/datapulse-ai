"""DataPulse AI: a check-up for CSV files."""

from .clean import clean
from .report import make_report
from .table import DataError, read_table

__all__ = ["DataError", "check", "clean", "make_report", "read_table"]


def check(data: bytes) -> dict:
    """Everything the page needs for one file."""
    table = read_table(data)
    csv, changes = clean(table)
    return {"report": make_report(table), "changes": changes, "csv": csv}

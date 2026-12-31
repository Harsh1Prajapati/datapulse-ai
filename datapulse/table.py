"""Reads a CSV file and works out what each column holds. Standard library only."""

import csv
import io
import re
from collections import Counter
from dataclasses import dataclass, field
from datetime import date, datetime

MAX_ROWS = 50_000
MAX_COLUMNS = 200
MAX_BYTES = 10 * 1024 * 1024
MOSTLY = 0.85  # This share of the values has to fit before a column gets its type.

MISSING = {"", "na", "n/a", "nan", "null", "none", "-", "--", "?", "#n/a"}
YES_NO = {"yes", "no", "y", "n", "true", "false"}
NUMBER = re.compile(r"(?:\d{1,3}(?:,\d{2,3})+|\d+)(?:\.\d+)?(?:e[+-]?\d+)?|\.\d+", re.IGNORECASE)
MONEY = re.compile(r"^(?:₹|\$|€|£|rs\.?|inr|usd|eur)\s*|\s*(?:₹|€|%|inr|usd|eur)$", re.IGNORECASE)
ID_NAME = re.compile(r"(?i:(?:^|[^a-z])(?:id|code|no|number|sku))$|[a-z]I[dD]$")
SPLIT_DATE = re.compile(r"^(\d{1,4})([/.-])(\d{1,2})\2(\d{2,4})(?:[ T]\d{1,2}:\d{2}.*)?$")
WORD_DATES = ("%d %b %Y", "%d %B %Y", "%b %d, %Y", "%B %d, %Y", "%d-%b-%Y", "%d-%b-%y")


class DataError(ValueError):
    """The file cannot be used; the message is written for the person who sent it."""


@dataclass
class Column:
    name: str
    raw: list[str]
    kind: str = "text"
    day_first: bool = True
    unclear_dates: bool = False
    values: list = field(default_factory=list)  # Parsed values; None where missing or odd.
    missing: list[bool] = field(default_factory=list)

    @property
    def odd(self) -> list[int]:
        """Rows with a value that does not fit the type of the column."""
        return [i for i, value in enumerate(self.values) if value is None and not self.missing[i]]

    @property
    def present(self) -> list:
        return [value for value in self.values if value is not None]


@dataclass
class Table:
    columns: list[Column]
    lines: list[int]  # The row number each record has in a spreadsheet.
    delimiter: str
    uneven: list[int]

    @property
    def rows(self) -> int:
        return len(self.lines)

    def record(self, i: int) -> tuple[str, ...]:
        return tuple(column.raw[i] for column in self.columns)


def read_table(data: bytes) -> Table:
    if len(data) > MAX_BYTES:
        raise DataError(f"The file is larger than {MAX_BYTES // 1024 // 1024} MB.")
    if data.startswith((b"PK\x03\x04", b"\xd0\xcf\x11\xe0")):
        raise DataError("This is an Excel file. Save it as CSV first, then try again.")
    text = decode(data)
    if not text.strip():
        raise DataError("The file is empty.")
    delimiter = find_delimiter(text)
    try:
        records = list(csv.reader(io.StringIO(text, newline=""), delimiter=delimiter))
    except csv.Error as error:
        raise DataError(f"The file could not be read as CSV: {error}.") from error

    start = next(i for i, record in enumerate(records) if any(cell.strip() for cell in record))
    header = name_columns(records[start])
    if len(header) > MAX_COLUMNS:
        raise DataError(f"The file has {len(header)} columns; {MAX_COLUMNS} is the limit.")
    rows, lines, uneven = [], [], []
    for number, record in enumerate(records[start + 1 :], start + 2):
        if not any(cell.strip() for cell in record):
            continue
        if len(record) != len(header):
            uneven.append(number)
            record = (record + [""] * len(header))[: len(header)]
        rows.append(record)
        lines.append(number)
    if not rows:
        raise DataError("The file has a header but no rows.")
    if len(rows) > MAX_ROWS:
        raise DataError(f"The file has {len(rows):,} rows; {MAX_ROWS:,} is the limit.")
    columns = [find_type(Column(name, list(cells))) for name, cells in zip(header, zip(*rows, strict=True), strict=True)]
    return Table(columns, lines, delimiter, uneven)


def decode(data: bytes) -> str:
    if data.startswith((b"\xff\xfe", b"\xfe\xff")):
        return data.decode("utf-16", errors="replace")
    try:
        return data.decode("utf-8-sig")
    except UnicodeDecodeError:
        return data.decode("cp1252", errors="replace")


def find_delimiter(text: str) -> str:
    """The delimiter that splits the first lines into the most columns, the same number every time."""
    lines = [line for line in text.splitlines()[:30] if line.strip()]

    def fit(delimiter: str) -> tuple[float, int]:
        (width, times), *_ = Counter(len(r) for r in csv.reader(lines, delimiter=delimiter)).most_common(1)
        return (times / len(lines) if width > 1 else 0, width)

    return max(",;\t|", key=fit)


def name_columns(cells: list[str]) -> list[str]:
    names: list[str] = []
    for i, cell in enumerate(cells, 1):
        name = base = " ".join(cell.split()) or f"Column {i}"
        copy = 2
        while name in names:
            name, copy = f"{base} ({copy})", copy + 1
        names.append(name)
    return names


def is_missing(cell: str) -> bool:
    return cell.strip().lower() in MISSING


def to_number(cell: str) -> float | None:
    text = cell.strip()
    negative = text.startswith("(") and text.endswith(")")
    text = MONEY.sub("", text.strip("()") if negative else text)
    if text[:1] in "+-" and text:
        negative, text = negative or text[0] == "-", MONEY.sub("", text[1:])
    # 00712 is a code or a phone number: as a number it would lose its zeros.
    if not NUMBER.fullmatch(text) or re.match(r"0\d", text):
        return None
    number = float(text.replace(",", ""))
    return -number if negative else number


def to_date(cell: str, day_first: bool = True) -> date | None:
    text = " ".join(cell.split())
    if match := SPLIT_DATE.match(text):
        a, _, b, c = match.groups()
        if len(a) == 4:
            year, month, day = a, b, c
        elif len(a) <= 2 and len(c) in (2, 4):
            day, month, year = (a, b, c) if day_first else (b, a, c)
        else:
            return None
        try:
            return date(int(year) + (2000 if len(year) == 2 else 0), int(month), int(day))
        except ValueError:
            return None
    if text[:1].isalnum() and any(c.isalpha() for c in text):
        for pattern in WORD_DATES:
            try:
                return datetime.strptime(text, pattern).date()
            except ValueError:
                pass
    return None


def find_type(column: Column) -> Column:
    column.missing = [is_missing(cell) for cell in column.raw]
    present = [cell for cell, gone in zip(column.raw, column.missing, strict=True) if not gone]
    if not present:
        column.kind, column.values = "empty", [None] * len(column.raw)
        return column

    def use(kind: str, parse) -> bool:
        values = [None if gone else parse(cell) for cell, gone in zip(column.raw, column.missing, strict=True)]
        if sum(v is not None for v in values) < MOSTLY * len(present):
            return False
        column.kind, column.values = kind, values
        return True

    first, second = slash_parts(present)
    column.day_first = not (any(n > 12 for n in second) and not any(n > 12 for n in first))
    different = len({cell.strip() for cell in present})
    if not (use("number", to_number) or use("date", lambda cell: to_date(cell, column.day_first))):
        column.values = [None if gone else cell for cell, gone in zip(column.raw, column.missing, strict=True)]
        if all(cell.strip().lower() in YES_NO for cell in present):
            column.kind = "yes or no"
        elif different <= max(12, len(present) * 0.05) and different <= len(present) / 2:
            column.kind = "category"
    if column.kind == "date":
        column.unclear_dates = bool(first) and max(first + second) <= 12
    if ID_NAME.search(column.name) and column.kind in ("number", "text") and different >= 0.9 * len(present):
        column.kind = "id"
        column.values = [None if gone else cell.strip() for cell, gone in zip(column.raw, column.missing, strict=True)]
    return column


def slash_parts(cells: list[str]) -> tuple[list[int], list[int]]:
    """First and second numbers of dates such as 03/04/2026, which can be read in two ways."""
    pairs = [(int(m[1]), int(m[3])) for m in map(SPLIT_DATE.match, map(str.strip, cells)) if m and len(m[1]) <= 2]
    return [a for a, _ in pairs], [b for _, b in pairs]

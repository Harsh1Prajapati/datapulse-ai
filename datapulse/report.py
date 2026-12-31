"""Turns a table into a check-up: problems, a description of each column, and what stands out."""

import re
from collections import Counter, defaultdict
from datetime import date
from itertools import combinations
from statistics import correlation, fmean, quantiles

from .table import Column, Table

STRIP = 60  # Slices in the picture of a column, from its first row to its last.
FEW = 20  # With fewer values than this, patterns are too easily an accident.


def make_report(table: Table) -> dict:
    problems, bad = find_problems(table)
    cells = table.rows * len(table.columns)
    return {
        "rows": table.rows,
        "cells": cells,
        "ready": 1 - len(bad) / cells,
        "problems": problems,
        "columns": [describe(column, {i for i, c in bad if c == n}) for n, column in enumerate(table.columns)],
        "findings": find_patterns(table),
    }


# Problems


def find_problems(table: Table) -> tuple[list[dict], set[tuple[int, int]]]:
    """The problems, and the cells (row, column) that need a look before the data is used."""
    problems: list[dict] = []
    bad: set[tuple[int, int]] = set()

    def add(text: str, rows: list[int], column: int | None = None, fixed: bool = False, mark: bool = True):
        name = None if column is None else table.columns[column].name
        problems.append({"text": text, "column": name, "count": len(rows), "fixed": fixed, "lines": [table.lines[i] for i in rows[:5]]})
        if mark:
            bad.update((i, c) for i in rows for c in (range(len(table.columns)) if column is None else [column]))

    if table.uneven:
        rows = [i for i, line in enumerate(table.lines) if line in set(table.uneven)]
        add(f"{count(rows, 'row')} {has(rows)} more or fewer cells than the header. A comma inside a value is the usual reason.", rows)
    seen: set[tuple[str, ...]] = set()
    copies = []
    for i in range(table.rows):
        record = table.record(i)
        if record in seen:
            copies.append(i)
        seen.add(record)
    repeats = set(copies)
    if copies:
        add(f"{count(copies, 'row')} {'is an exact copy' if len(copies) == 1 else 'are exact copies'} of an earlier row.", copies, fixed=True)

    for c, column in enumerate(table.columns):
        name = column.name
        if column.kind == "empty":
            add(f"{name} is empty in every row.", list(range(table.rows)), c)
            continue
        gone = [i for i, missing in enumerate(column.missing) if missing]
        if gone:
            add(f"{name} is missing in {count(gone, 'row')} ({percent(len(gone) / table.rows)}).", gone, c)
        if column.odd:
            kind = {"number": "numbers", "date": "dates"}[column.kind]
            add(f"{name} holds {kind}, but {count(column.odd, 'value')} {'is' if len(column.odd) == 1 else 'are'} not: {quote(column.raw[i] for i in column.odd)}.", column.odd, c)
        if column.kind == "id":
            first = [i for i in range(table.rows) if i not in repeats]  # Exact copies are a problem of their own.
            times = Counter(column.values[i] for i in first if column.values[i] is not None)
            rows = [i for i in first if times[column.values[i]] > 1]
            if rows:
                add(f"{name} should be different in every row, but {count(rows, 'row')} share one: {quote(column.values[i] for i in rows)}.", rows, c)
        if column.kind in ("category", "text", "yes or no"):
            swaps = spelling(column)
            rows = [i for i, value in enumerate(column.values) if value in swaps]
            if rows:
                right, wrong = Counter(swaps[column.values[i]] for i in rows).most_common(1)[0][0], []
                wrong = [value for value in dict.fromkeys(column.values[i] for i in rows) if swaps[value] == right]
                add(f"{name} writes the same thing in different ways. {quote([right])} is also written {quote(wrong)}.", rows, c, fixed=True)
        if column.kind in ("number", "date") and (far := outliers(column)):
            low, high = usual_range(column)
            add(f"{name} has {count(far, 'value')} far from the rest: {quote(column.raw[i] for i in far)}. Most are between {show(low)} and {show(high)}.", far, c)
        if column.unclear_dates:
            add(f"{name} can be read as day first or month first. This report reads the day first.", [i for i, v in enumerate(column.values) if v], c, mark=False)
        if len(set(column.present)) == 1 and table.rows > 1 and not gone:
            add(f"{name} is the same in every row: {quote([column.raw[0]])}. It tells you nothing about the rows.", [], c, mark=False)
    problems.sort(key=lambda p: -p["count"])
    return problems, bad


def spelling(column: Column) -> dict[str, str]:
    """Values that differ only in capitals, spaces or dots, and the most common way to write each."""
    groups: dict[str, Counter] = defaultdict(Counter)
    for value in column.present:
        groups[re.sub(r"[\s._-]+", " ", value).strip().casefold()][value] += 1
    swaps = {}
    for ways in groups.values():
        if len(ways) == 1 and next(iter(ways)) == " ".join(next(iter(ways)).split()):
            continue
        tidy: Counter = Counter()
        for way, times in ways.items():
            tidy[" ".join(way.split())] += times
        best = max(tidy, key=lambda way: (tidy[way], not way.isupper() and not way.islower()))
        swaps.update({way: best for way in ways if way != best})
    return swaps


def as_numbers(column: Column) -> list[float]:
    return [v.toordinal() if isinstance(v, date) else v for v in column.present]


def fences(column: Column) -> tuple[float, float] | None:
    numbers = as_numbers(column)
    if len(numbers) < FEW:
        return None
    low, _, high = quantiles(numbers, n=4)
    spread = high - low
    if not spread:
        return None
    # Three spreads away from the middle half is far. Where the values simply trail off, the fence
    # moves out with them until there is a real gap.
    bottom, top = low - 3 * spread, high + 3 * spread
    for number in sorted(numbers):
        if top < number <= top + spread:
            top = number
    for number in sorted(numbers, reverse=True):
        if bottom - spread <= number < bottom:
            bottom = number
    return bottom, top


def outliers(column: Column) -> list[int]:
    """The rows whose value lies outside the fences."""
    if not (limits := fences(column)):
        return []
    return [i for i, v in enumerate(column.values) if v is not None and not limits[0] <= (v.toordinal() if isinstance(v, date) else v) <= limits[1]]


def usual_range(column: Column):
    far = set(outliers(column))
    usual = [v for i, v in enumerate(column.values) if v is not None and i not in far]
    return min(usual), max(usual)


# Columns


def describe(column: Column, bad: set[int]) -> dict:
    rows, present = len(column.raw), column.present
    slices = min(STRIP, rows)
    strip = [[0, 0, 0] for _ in range(slices)]  # Rows, missing, other trouble
    for i in range(rows):
        part = strip[i * slices // rows]
        part[0] += 1
        if column.missing[i]:
            part[1] += 1
        elif i in bad:
            part[2] += 1
    result = {
        "name": column.name,
        "kind": column.kind,
        "missing": sum(column.missing),
        "trouble": len(bad) - sum(column.missing[i] for i in bad),
        "different": len(set(present)),
        "strip": strip,
    }
    if column.kind == "number" and len(present) > 1:
        low, middle, high = quantiles(present, n=4, method="inclusive")
        result["stats"] = {"Lowest": min(present), "Middle": middle, "Average": round(fmean(present), 2), "Highest": max(present), "Half are between": [low, high]}
        result["bars"] = histogram(column)
    elif column.kind == "date" and present:
        result["stats"] = {"First": min(present).isoformat(), "Last": max(present).isoformat()}
        months = Counter(day.strftime("%Y-%m") for day in usual(column) if day)
        if 1 < len(months) <= 36:
            result["bars"] = [[month, months[month]] for month in sorted(months)]
    elif column.kind in ("category", "yes or no"):
        swaps = spelling(column)
        result["bars"] = [list(item) for item in Counter(swaps.get(v, v) for v in present).most_common(8)]
    return result


def histogram(column: Column) -> list[list]:
    """At most ten bars with round edges. Far-away values are left out, or they would flatten the rest."""
    far = set(outliers(column))
    numbers = [v for i, v in enumerate(column.values) if v is not None and i not in far]
    low, high = min(numbers), max(numbers)
    if low == high:
        return []
    if high - low <= 12 and all(n == int(n) for n in numbers):
        times = Counter(numbers)
        return [[show(n), times[n]] for n in range(int(low), int(high) + 1)]
    power = 10.0 ** -12
    while not (step := next((n * power for n in (1, 2, 2.5, 5) if (high - low) / (n * power) <= 9), 0)):
        power *= 10
    if all(n == int(n) for n in numbers):
        step = max(step, 1)
    start = int(low // step)
    bars = Counter(int(n // step) for n in numbers)
    return [[f"{show(i * step)} to {show((i + 1) * step)}", bars[i]] for i in range(start, max(bars) + 1)]


# What stands out


def find_patterns(table: Table) -> list[dict]:
    """The strongest patterns first. They describe this file and prove no cause."""
    numbers = [c for c in table.columns if c.kind == "number" and len(set(c.present)) > 2]
    groups = [c for c in table.columns if c.kind in ("category", "yes or no")]
    days = [c for c in table.columns if c.kind == "date"]
    found = []
    clean = {id(c): usual(c) for c in numbers}

    for a, b in combinations(numbers, 2):
        pairs = [(x, y) for x, y in zip(clean[id(a)], clean[id(b)], strict=True) if x is not None and y is not None]
        if len(pairs) < FEW or len({x for x, _ in pairs}) < 3 or len({y for _, y in pairs}) < 3:
            continue
        r = correlation(*zip(*pairs, strict=True))
        if abs(r) >= 0.5:
            text = f"{a.name} and {b.name} rise together." if r > 0 else f"When {a.name} goes up, {b.name} goes down."
            found.append({"strength": r * r, "kind": "pair", "text": text, "note": f"Correlation {r:.2f} over {len(pairs):,} rows.", "points": thin(pairs), "axes": [a.name, b.name]})

    for group in groups:
        swaps = spelling(group)
        for number in numbers:
            sets = defaultdict(list)
            for g, n in zip(group.values, clean[id(number)], strict=True):
                if g is not None and n is not None:
                    sets[swaps.get(g, g)].append(n)
            sets = {g: values for g, values in sets.items() if len(values) >= 5}
            if len(sets) < 2:
                continue
            everything = [n for values in sets.values() for n in values]
            middle = fmean(everything)
            total = sum((n - middle) ** 2 for n in everything)
            share = sum(len(v) * (fmean(v) - middle) ** 2 for v in sets.values()) / total if total else 0
            if share >= 0.1:
                means = sorted(((g, fmean(v)) for g, v in sets.items()), key=lambda item: -item[1])
                (top, high), (bottom, low) = means[0], means[-1]
                found.append({
                    "strength": share, "kind": "groups",
                    "text": f"Average {number.name} is highest for {top} ({about(high)}) and lowest for {bottom} ({about(low)}).",
                    "note": f"{group.name} explains {percent(share)} of the differences in {number.name}.",
                    "bars": [[g, rounded(mean)] for g, mean in means[:8]],
                })

    for day in days:
        for number in numbers:
            months = defaultdict(float)
            for d, n in zip(usual(day), clean[id(number)], strict=True):
                if d and n is not None:
                    months[d.strftime("%Y-%m")] += n
            series = [[month, round(months[month], 2)] for month in sorted(months)][1:-1]  # The first and last month may be cut off.
            if len(series) < 6 or min(value for _, value in series) <= 0:
                continue
            before, after = fmean(v for _, v in series[:3]), fmean(v for _, v in series[-3:])
            change = after / before - 1
            if abs(change) >= 0.2:
                found.append({
                    "strength": min(abs(change), 1) / 2, "kind": "months",
                    "text": f"Monthly {number.name} went {'up' if change > 0 else 'down'} from about {about(before)} to {about(after)}.",
                    "note": f"Average of the first three and the last three full months, by {day.name}.", "bars": series,
                })
    found.sort(key=lambda f: -f["strength"])
    return found[:6]


def usual(column: Column) -> list:
    far = set(outliers(column))
    return [None if i in far else v for i, v in enumerate(column.values)]


def thin(pairs: list, most: int = 400) -> list:
    step = max(1, len(pairs) // most)
    return [list(pair) for pair in pairs[::step]]


# Words


def show(value) -> str:
    if isinstance(value, date):
        return f"{value.day} {value:%b %Y}"
    if value == int(value) and abs(value) < 1e15:
        return f"{int(value):,}"
    return f"{value:,.{2 if abs(value) >= 1 else 4}f}".rstrip("0").rstrip(".")


def rounded(value: float) -> float:
    """A calculated number, without decimals that mean nothing."""
    return round(value, 0 if abs(value) >= 100 else 1 if abs(value) >= 10 else 2)


def about(value: float) -> str:
    return show(rounded(value))


def percent(share: float) -> str:
    return "under 1%" if 0 < share < 0.01 else f"{share:.0%}"


def count(rows: list, word: str) -> str:
    return f"{len(rows):,} {word}{'' if len(rows) == 1 else 's'}"


def has(rows: list) -> str:
    return "has" if len(rows) == 1 else "have"


def quote(values, most: int = 3) -> str:
    different = list(dict.fromkeys(values))
    text = ", ".join(f"\u201c{v if len(v) <= 40 else v[:37] + '...'}\u201d" for v in different[:most])
    return text + (f" and {len(different) - most} more" if len(different) > most else "")

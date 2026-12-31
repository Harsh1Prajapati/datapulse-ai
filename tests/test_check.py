import csv
import io
import json
from datetime import date
from pathlib import Path

import pytest

from datapulse import DataError, check, clean, make_report, read_table
from datapulse.table import to_date, to_number

WEB = Path(__file__).resolve().parent.parent / "web"


def table(*lines: str):
    return read_table("\n".join(lines).encode())


def texts(t) -> str:
    return "\n".join(p["text"] for p in make_report(t)["problems"])


@pytest.mark.parametrize(("cell", "number"), [
    ("1200", 1200), ("1,200.50", 1200.5), ("12,34,567", 1234567), ("₹ 1,200", 1200), ("Rs. 40", 40), ("-3.5", -3.5), ("-$20", -20),
    ("(450)", -450), ("12%", 12), ("1e3", 1000), (".5", 0.5), ("0.75", 0.75), ("0", 0),
    ("00712", None), ("12 apples", None), ("abc", None), ("1.2.3", None), ("", None), ("-", None),
])
def test_numbers(cell, number):
    assert to_number(cell) == number


@pytest.mark.parametrize(("cell", "day_first", "day"), [
    ("2026-04-03", True, date(2026, 4, 3)), ("03/04/2026", True, date(2026, 4, 3)), ("03/04/2026", False, date(2026, 3, 4)),
    ("3 Apr 2026", True, date(2026, 4, 3)), ("April 3, 2026", True, date(2026, 4, 3)), ("2026-04-03 10:15", True, date(2026, 4, 3)),
    ("31/02/2026", True, None), ("someday", True, None), ("12", True, None),
])
def test_dates(cell, day_first, day):
    assert to_date(cell, day_first) == day


@pytest.mark.parametrize("delimiter", [",", ";", "\t", "|"])
def test_finds_the_delimiter(delimiter):
    t = read_table(f'a{delimiter}b\n1{delimiter}"x, y; z"\n2{delimiter}q\n'.encode())
    assert [c.name for c in t.columns] == ["a", "b"] and t.columns[1].raw == ["x, y; z", "q"]


def test_reads_other_encodings_and_headers():
    assert read_table("naïve,naïve,\n1,2,3".encode("cp1252")).columns[1].name == "naïve (2)"
    assert read_table("a,b\n1,2".encode("utf-16")).columns[0].name == "a"
    assert read_table(b"\xef\xbb\xbfa,\n1,2").columns[1].name == "Column 2"


@pytest.mark.parametrize(("data", "words"), [(b"", "empty"), (b" \n\n", "empty"), (b"a,b\n", "no rows"), (b"PK\x03\x04...", "Excel")])
def test_says_why_a_file_cannot_be_used(data, words):
    with pytest.raises(DataError, match=words):
        read_table(data)


def test_column_types():
    rows = (f"A{i},0980000{i:04},{i % 28 + 1}/01/2026,{i * 10},{'yes' if i % 2 else 'no'},{'Pune' if i % 3 else 'Delhi'},note number {i}" for i in range(40))
    t = table("Order ID,phone,when,amount,paid,city,note", *rows)
    assert [c.kind for c in t.columns] == ["id", "text", "date", "number", "yes or no", "category", "text"]


def test_day_or_month_first():
    assert table("d", "13/01/2026", "02/01/2026").columns[0].values[1] == date(2026, 1, 2)
    assert table("d", "01/13/2026", "02/01/2026").columns[0].values[1] == date(2026, 2, 1)
    assert "day first or month first" in texts(table("d,n", "03/01/2026,1", "02/01/2026,2"))


def test_problems_name_the_rows_of_the_spreadsheet():
    t = table("id,city,n", "1,Pune,5", "", "2,pune ,x", "3,Pune,", *(f"{i},Delhi,{i}" for i in range(4, 20)), "3,Pune,")
    found = {p["text"]: p for p in make_report(t)["problems"]}
    odd = next(p for text, p in found.items() if "holds numbers" in text)
    assert odd["lines"] == [4] and "“x”" in odd["text"]
    assert found["1 row is an exact copy of an earlier row."]["lines"] == [22]
    assert any("different ways" in text for text in found)
    assert not any("should be different" in text for text in found)  # Only the exact copy repeats an id.


def test_repeated_ids():
    assert "2 rows share one: “7”" in texts(table("id,n", *(f"{i},{i}" for i in range(20)), "7,99"))


def test_far_values_need_a_real_gap():
    assert "far from the rest: “9,000”" in texts(table("n,m", *(f"{i},{i}" for i in range(40)), '"9,000",5'))
    assert "far from the rest" not in texts(table("n,m", *(f"{round(1.15**i)},{i}" for i in range(30))))


def test_ready_share_counts_cells():
    assert make_report(table("a,b", "1,2", ",4"))["ready"] == 0.75
    assert make_report(table("a,b", "1,2", "3,4"))["problems"] == []


def test_patterns():
    rows = [f"2026-{i // 28 + 1:02}-{i % 28 + 1:02},{i},{i * 2 + i % 5},{'north' if i % 2 else 'south'},{(20 if i % 2 else 5) + i % 3}" for i in range(28 * 12)]
    found = [f["text"] for f in make_report(table("day,a,b,side,score", *rows))["findings"]]
    assert "a and b rise together." in found
    assert "Average score is highest for north (21) and lowest for south (6)." in found
    assert any(text.startswith("Monthly a went up") for text in found)


def test_no_patterns_in_few_rows():
    assert make_report(table("a,b", "1,2", "2,4", "3,6"))["findings"] == []


def test_the_repaired_copy():
    t = table("id,city,amount,when,share", '007,Pune,"₹1,200",03/04/2026,5%', "008, Pune,n/a,13/04/2026 10:30,6%", "009,PUNE,300.50,14/04/2026,7%", "009,PUNE,300.50,14/04/2026,7%")
    text, changes = clean(t)
    assert list(csv.reader(io.StringIO(text)))[1:] == [
        ["007", "Pune", "1200", "2026-04-03", "5%"], ["008", "Pune", "", "2026-04-13 10:30", "6%"], ["009", "Pune", "300.5", "2026-04-14", "7%"],
    ]
    assert {c["what"]: c["count"] for c in changes}["Repeated rows removed"] == 1


def test_a_value_that_needs_a_guess_stays():
    text, _ = clean(table("n,m", *(f"{i},{i}" for i in range(20)), "about 5,1"))
    assert "about 5,1" in text


def test_repairing_twice_changes_nothing():
    once, _ = clean(read_table((WEB / "sample.csv").read_bytes()))
    again, changes = clean(read_table(once.encode()))
    assert again == once and changes == []


def test_the_saved_sample_report_is_up_to_date():
    assert json.loads((WEB / "sample.json").read_text(encoding="utf-8")) == json.loads(json.dumps(check((WEB / "sample.csv").read_bytes())))

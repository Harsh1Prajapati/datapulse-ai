# DataPulse AI

A check-up for CSV files. Drop a file and get every problem with its row numbers, a description of each column, the
patterns that stand out, and a repaired copy.

**Try it:** https://harsh1prajapati.github.io/datapulse-ai/ (your file stays in your browser)

![Start page with the pulse of a sample file: red spikes where cells need a look, a flat stretch where ratings are missing](screenshot.png)

## What it finds

- Missing values, exact copies of rows, rows with too many or too few cells
- Values that do not fit their column, such as "free" in a column of prices
- One thing written in several ways: "Mumbai", "mumbai " and "MUMBAI"
- Numbers and dates far away from the rest, IDs used twice, dates that can be read in two ways
- Columns that move together, groups that differ, and monthly totals that rise or fall

**The pulse** shows each column from the first row to the last. Spikes are cells that need a look and flat stretches
are missing values, so you can see where in the file something went wrong.

**The repaired copy** has one spelling for each thing, plain numbers, dates as year-month-day and no repeated rows.
Anything that would need a guess stays as it was and is listed for you.

It understands Indian and Western commas (12,34,567 and 1,234,567), ₹, Rs., $ and %, and keeps phone numbers and codes
such as 00712 as they are.

## Run it yourself

You need Python 3.12 or newer.

```bash
git clone https://github.com/Harsh1Prajapati/datapulse-ai.git
cd datapulse-ai
pip install -r requirements.txt
uvicorn datapulse.app:app
```

Open http://127.0.0.1:8000. Files are checked in memory and never saved.

| Address | Use |
|---|---|
| `POST /api/report` | The check-up as JSON; send the file as `file` |
| `POST /api/clean` | The repaired copy as CSV |
| `/docs` | Try both in the browser |

```bash
curl -F file=@web/sample.csv http://127.0.0.1:8000/api/report
```

## How it is built

| File | What it does |
|---|---|
| `datapulse/table.py` | Finds the encoding and the delimiter, and works out the type of each column |
| `datapulse/report.py` | Problems, column descriptions and patterns |
| `datapulse/clean.py` | The repaired copy |
| `datapulse/app.py` | The FastAPI server |
| `web/` | The page |
| `make_sample.py` | Makes the sample file, 485 made-up food orders with mistakes in them |

The check-up uses only the Python standard library. That is why the public page needs no server: it loads the same
Python files into the browser with [Pyodide](https://pyodide.org) and runs them there.

A value counts as far away when it is more than three times the spread of the middle half beyond that half, and there is a
real gap before it. A pattern needs at least 20 rows and a correlation of 0.5 or more; for groups, they have to explain
at least 10% of the differences.

Everything is worked out with fixed rules and statistics. No AI model is called, despite the name.

Limits: 10 MB, 50,000 rows, 200 columns, one table per file. Excel files have to be saved as CSV first.

## Tests

```bash
pip install -r requirements-dev.txt
pytest
```

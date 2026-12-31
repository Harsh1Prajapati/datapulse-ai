"""Writes web/sample.csv, made-up orders with the kinds of mistakes real files have, and its finished check-up."""

import csv
import json
import random
from datetime import date, timedelta
from pathlib import Path

from datapulse import check

random.seed(7)
CITIES = {"Mumbai": 28, "Pune": 33, "Delhi": 41, "Jaipur": 47}
ITEMS = {"Thali": 260, "Biryani": 320, "Dosa": 140, "Pizza": 410}

rows = []
for i in range(480):
    day = date(2025, 1, 6) + timedelta(days=int(i * 0.72))
    city, item = random.choices(list(CITIES), [5, 3, 3, 2])[0], random.choices(list(ITEMS), [4, 3, 4, 2])[0]
    distance = round(random.uniform(0.8, 9.5), 1)
    minutes = round(CITIES[city] * 0.6 + distance * 3.1 + random.gauss(0, 4))
    amount = round(ITEMS[item] * random.choice([1, 1, 2, 2, 3]) * (1 + i / 700) + random.uniform(-15, 15))
    rating = max(1, min(5, round(6.1 - minutes / 19 + random.gauss(0, 0.5))))
    rows.append([f"OR-{1001 + i}", day.strftime("%d/%m/%Y"), city, item, f"{amount:,}", distance, minutes, rating, random.choice(["UPI", "UPI", "Card", "Cash"])])

for i in random.sample(range(480), 34):
    rows[i][2] = random.choice([rows[i][2].lower(), rows[i][2].upper(), rows[i][2] + " "])
for i in [*range(301, 338), *random.sample(range(480), 12)]:  # One bad week, and a few here and there
    rows[i][7] = random.choice(["", "N/A"])
for i, value in zip(random.sample(range(480), 4), ["abc", "free", "two hundred", "#REF!"], strict=True):
    rows[i][4] = value
rows[77][6], rows[260][6] = 999, 640
rows[122][1] = "14/03/2052"
rows[190][0] = rows[189][0]
for i in (50, 141, 222, 391, 402):
    rows.insert(i, list(rows[i - 1]))

WEB = Path(__file__).parent / "web"
with (WEB / "sample.csv").open("w", newline="", encoding="utf-8") as file:
    writer = csv.writer(file)
    writer.writerow(["Order ID", "Order date", "City", "Item", "Amount", "Distance km", "Minutes", "Rating", "Paid by"])
    writer.writerows(rows)

(WEB / "sample.json").write_text(json.dumps(check((WEB / "sample.csv").read_bytes()), ensure_ascii=False), encoding="utf-8")

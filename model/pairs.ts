/** Writes pairs of bills with the right answer, for training: node model/pairs.ts */
import { mkdirSync, writeFileSync } from "node:fs";
import { joinLines, readBills } from "../src/core/bills.ts";
import { findLayout } from "../src/core/columns.ts";
import { likelyPairs, SIGNALS } from "../src/core/match.ts";
import { makeMonth, randomFrom, USUAL, type Month } from "../src/core/sample.ts";
import type { Bill } from "../src/core/types.ts";

export function billsOf(month: Month): { books: Bill[]; portal: Bill[] } {
  const read = (rows: Month["books"], side: "books" | "portal"): Bill[] => joinLines(readBills(rows, findLayout(rows)!, side).bills).bills;
  return { books: read(month.books, "books"), portal: read(month.portal, "portal") };
}

export const isSame = (month: Month, book: Bill, portal: Bill): boolean =>
  book.rows.some((row) => portal.rows.includes(month.truth.get(row) ?? -1));

if (import.meta.main) {
  const out = [[...SIGNALS, "month", "same"].join(",")];
  for (let seed = 1; seed <= 400; seed++) {
    const random = randomFrom(seed * 7919);
    // Every shop is differently careful, so the amount of trouble changes from month to month.
    const care = 0.4 + 1.6 * random();
    const trouble = { ...USUAL, number: Math.min(0.95, USUAL.number * care), date: USUAL.date * care, amount: USUAL.amount * care, gstin: USUAL.gstin * care };
    const month = makeMonth(seed, { suppliers: 10 + Math.floor(random() * 40), trouble });
    const { books, portal } = billsOf(month);
    for (const { book, portal: other, signals } of likelyPairs(books, portal))
      out.push([...signals.map((x) => Number(x.toFixed(4))), seed, +isSame(month, book, other)].join(","));
  }
  mkdirSync("model/data", { recursive: true });
  writeFileSync("model/data/pairs.csv", out.join("\n"));
  console.log(`${out.length - 1} pairs, ${out.filter((line) => line.endsWith(",1")).length} of them the same bill`);
}

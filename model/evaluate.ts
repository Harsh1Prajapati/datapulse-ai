/** Matches whole months the model never saw, next to the two ways people do it in a spreadsheet: node model/evaluate.ts */
import { writeFileSync } from "node:fs";
import trained from "../src/core/model.json" with { type: "json" };
import { matchBills, RUPEE, SURE, type Model } from "../src/core/match.ts";
import { makeMonth, USUAL, type Trouble } from "../src/core/sample.ts";
import { plainNumber } from "../src/core/text.ts";
import type { Bill } from "../src/core/types.ts";
import { billsOf, isSame } from "./pairs.ts";

type Found = { book: Bill; portal: Bill; sure: boolean }[];
type Way = (books: Bill[], portal: Bill[]) => Found;

const byKey = (key: (bill: Bill) => string, fits: (b: Bill, p: Bill) => boolean = () => true): Way => (books, portal) => {
  const index = new Map(portal.map((bill) => [key(bill), bill]));
  return books.flatMap((book) => {
    const other = index.get(key(book));
    return other && fits(book, other) ? [{ book, portal: other, sure: true }] : [];
  });
};
const WAYS: Record<string, Way> = {
  "Same GSTIN and bill number (VLOOKUP)": byKey((b) => `${b.gstin}|${b.number}`),
  "Same, after cleaning the numbers, amount within ₹1": byKey((b) => `${b.gstin}|${plainNumber(b.number)}`, (b, p) => Math.abs(b.taxable - p.taxable) <= RUPEE),
  "DataPulse": (books, portal) => matchBills(books, portal, trained as Model).matches.map((m) => ({ ...m, sure: m.chance >= SURE && !m.rival })),
};
const SETS: Record<string, Trouble> = {
  "usual mistakes": USUAL,
  "careless books": { ...USUAL, number: 0.85, date: 0.35, amount: 0.15, gstin: 0.12 },
  "mistakes not in training": { ...USUAL, unseen: 0.4 },
};

const report: Record<string, Record<string, object>> = {};
for (const [set, trouble] of Object.entries(SETS)) {
  report[set] = {};
  const months = Array.from({ length: 100 }, (_, i) => makeMonth(50_000 + i, { suppliers: 30, trouble }));
  const read = months.map(billsOf);
  for (const [name, way] of Object.entries(WAYS)) {
    let real = 0, right = 0, wrong = 0, asked = 0, askedRight = 0;
    months.forEach((month, i) => {
      const { books, portal } = read[i]!;
      real += books.filter((book) => portal.some((p) => isSame(month, book, p))).length;
      for (const { book, portal: other, sure } of way(books, portal)) {
        const good = isSame(month, book, other);
        if (sure && good) right++;
        else if (sure) wrong++;
        else asked++;
        if (!sure && good) askedRight++;
      }
    });
    const share = (n: number, of: number): number => Math.round((n / of) * 1000) / 10;
    report[set]![name] = { bills: real, "found %": share(right, real), "found or asked %": share(right + askedRight, real), "wrong %": Math.round((wrong / (right + wrong)) * 10000) / 100, "asked %": share(asked, real) };
  }
  console.log(`\n${set}`);
  console.table(report[set]);
}
writeFileSync("model/report.json", JSON.stringify(report, null, 2) + "\n");

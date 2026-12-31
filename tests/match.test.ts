import assert from "node:assert/strict";
import { test } from "node:test";
import { billsOf, isSame } from "../model/pairs.ts";
import { ASK, chanceOf, learn, matchBills, pairKey, signalsOf, SURE } from "../src/core/match.ts";
import { makeMonth } from "../src/core/sample.ts";
import type { Bill } from "../src/core/types.ts";
import { bill, MODEL } from "./help.ts";

const chance = (change: Partial<Bill>): number => chanceOf(MODEL, signalsOf(bill("books", change), bill("portal")));

test("one slip does not hide a bill", () => {
  const slips: Record<string, Partial<Bill>> = {
    "nothing wrong": {}, "only the serial typed": { number: "42" }, "other signs": { number: "INV 2026-27 42" }, "letter O for zero": { number: "INV/2026-27/OO42" },
    "digits swapped": { number: "INV/2026-27/0024" }, "date a few days off": { date: "2026-11-09" }, "day and month swapped": { date: "2026-05-11" }, "no date": { date: "" },
    "GSTIN of another branch": { gstin: "24AAPFU0939F1Z1" }, "GSTIN with swapped digits": { gstin: "27AAPFU0993F1ZV" }, "amount rounded": { taxable: 10_001 }, "amount mistyped": { taxable: 1_000 },
  };
  for (const [name, change] of Object.entries(slips)) assert.ok(chance(change) >= SURE, `${name}: ${chance(change).toFixed(2)}`);
});

test("another bill of the same supplier is not taken for this one", () => {
  assert.ok(chance({ number: "INV/2026-27/0057", taxable: 4_350, date: "2026-11-19" }) < ASK);
  assert.ok(chance({ number: "INV/2026-27/0043", taxable: 4_350 }) < SURE, "next number on the same day");
});

test("a monthly bill with the same amount is told apart by its number", () => {
  const books = [bill("books", { number: "12", date: "2026-11-01" }), bill("books", { number: "13", date: "2026-11-15" })];
  const portal = [bill("portal", { number: "R/0013", date: "2026-11-15" }), bill("portal", { number: "R/0012", date: "2026-11-01" })];
  const { matches } = matchBills(books, portal, MODEL);
  assert.deepEqual(matches.map((m) => [m.book.number, m.portal.number]).sort(), [["12", "R/0012"], ["13", "R/0013"]]);
});

test("no bill is used twice", () => {
  for (let seed = 900; seed < 910; seed++) {
    const { books, portal } = billsOf(makeMonth(seed));
    const { matches } = matchBills(books, portal, MODEL);
    assert.equal(new Set(matches.map((m) => m.book.id)).size, matches.length);
    assert.equal(new Set(matches.map((m) => m.portal.id)).size, matches.length);
  }
});

test("an answer decides the pair", () => {
  const [book, other] = [bill("books", { number: "99", taxable: 7_000 }), bill("portal")];
  assert.equal(matchBills([book], [other], MODEL).matches.length, 0);
  assert.equal(matchBills([book], [other], MODEL, { [pairKey(book, other)]: true }).matches.length, 1);
  const twin = bill("books");
  assert.equal(matchBills([twin], [other], MODEL, { [pairKey(twin, other)]: false }).matches.length, 0);
});

test("answers teach the model a little, but never much", () => {
  const signals = signalsOf(bill("books", { number: "X", taxable: 9_800, date: "2026-11-07" }), bill("portal"));
  let model = MODEL;
  const before = chanceOf(model, signals);
  for (let i = 0; i < 200; i++) model = learn(model, MODEL, signals, true);
  assert.ok(chanceOf(model, signals) > before);
  for (const [name, weight] of Object.entries(model.weights)) assert.ok(Math.abs(weight - MODEL.weights[name as never]) <= 1.0001);
});

test("on months it never saw, it finds nearly all bills and makes nearly no mistakes", () => {
  let real = 0, right = 0, wrong = 0;
  for (let seed = 70_000; seed < 70_030; seed++) {
    const month = makeMonth(seed, { suppliers: 30 });
    const { books, portal } = billsOf(month);
    real += books.filter((b) => portal.some((p) => isSame(month, b, p))).length;
    for (const m of matchBills(books, portal, MODEL).matches) {
      if (m.chance < SURE || m.rival) continue;
      if (isSame(month, m.book, m.portal)) right++;
      else wrong++;
    }
  }
  assert.ok(right / real > 0.96, `found ${right} of ${real}`);
  assert.ok(wrong / right < 0.002, `${wrong} wrong`);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { findLayout } from "../src/core/columns.ts";
import { messageFor } from "../src/core/message.ts";
import { billsIn, type Contents } from "../src/core/open.ts";
import { checkBills, lastDay, suppliersToChase } from "../src/core/result.ts";
import { makeMonth } from "../src/core/sample.ts";
import type { Bill, Rows } from "../src/core/types.ts";
import { bill, contents, MODEL } from "./help.ts";

const check = (books: Bill[], portal: Bill[], kept: Bill[] = []) => checkBills(contents(...books), contents(...portal), MODEL, {}, kept);
const only = (books: Bill[], portal: Bill[]) => {
  const { cases } = check(books, portal);
  assert.equal(cases.length, 1);
  return cases[0]!;
};

test("equal bills are safe to claim", () => {
  const one = only([bill("books", { number: "42" })], [bill("portal")]);
  assert.deepEqual([one.status, one.safe, one.held], ["ready", 1_800, 0]);
  assert.match(one.todo, /correct the bill number/);
  assert.ok(one.why.includes("Same GSTIN"));
});

test("only the smaller tax is safe when the amounts differ", () => {
  const less = only([bill("books")], [bill("portal", { taxable: 9_000 })]);
  assert.deepEqual([less.status, less.safe, less.held], ["differs", 1_620, 180]);
  const more = only([bill("books", { taxable: 9_000 })], [bill("portal")]);
  assert.deepEqual([more.status, more.safe, more.held], ["differs", 1_620, 180]);
});

test("IGST against CGST and SGST is held back whole", () => {
  const one = only([bill("books")], [bill("portal", { igst: 1_800, cgst: 0, sgst: 0 })]);
  assert.deepEqual([one.status, one.safe, one.held], ["differs", 0, 1_800]);
  assert.match(one.todo, /filed it with IGST, your books have CGST and SGST/);
});

test("bills on one side only", () => {
  assert.deepEqual([only([bill("books")], [])].map((c) => [c.status, c.safe, c.held]), [["waiting", 0, 1_800]]);
  assert.deepEqual([only([], [bill("portal")])].map((c) => [c.status, c.safe, c.held]), [["missing", 0, 1_800]]);
  const blocked = only([bill("books")], [bill("portal", { available: false, reason: "Late return" })]);
  assert.deepEqual([blocked.status, blocked.safe, blocked.held], ["blocked", 0, 1_800]);
  assert.match(blocked.todo, /Late return/);
});

test("credit notes always lower the credit", () => {
  const note = { taxable: -1_000, isNote: true };
  for (const [books, portal] of [[[bill("books", note)], []], [[], [bill("portal", note)]], [[bill("books", note)], [bill("portal", note)]]] as [Bill[], Bill[]][])
    assert.equal(check(books, portal).safe, -180);
});

test("mistakes on the bill itself are pointed out", () => {
  const wrong = only([bill("books", { gstin: "27AAPFU0993F1ZV" })], []);
  assert.match(wrong.hints[0]!, /not a real GSTIN/);
  assert.match(wrong.todo, /Correct the GSTIN/);
  assert.match(only([bill("books", { item: "Staff lunch, restaurant" })], []).hints[0]!, /17\(5\)/);
  assert.match(only([bill("books", { cgst: 1_000, sgst: 800 })], []).hints[0]!, /must be equal/);
});

test("the last day to claim is 30 November after the financial year", () => {
  assert.equal(lastDay("2026-04-01"), "2027-11-30");
  assert.equal(lastDay("2027-03-31"), "2027-11-30");
  assert.equal(lastDay("2027-04-01"), "2028-11-30");
  assert.equal(lastDay(""), "");
});

test("a bill kept from last month is found when the supplier files late", () => {
  const kept = bill("books", { number: "42", date: "2026-10-05", carried: "2026-10" });
  const { cases } = check([], [bill("portal", { date: "2026-10-05" })], [kept]);
  assert.deepEqual(cases.map((c) => [c.status, c.safe]), [["ready", 1_800]]);
  const again = check([bill("books", { number: "42", date: "2026-10-05" })], [], [kept]);
  assert.equal(again.cases.length, 1, "a kept bill that is in the file again counts once");
});

test("every bill of every month is in the result once, and no rupee is lost", () => {
  const page = (rows: Rows, side: Bill["side"]): Contents => billsIn({ name: "", side, unread: [], pages: [{ sheet: { name: "", rows }, layout: findLayout(rows)! }] });
  for (let seed = 1; seed <= 60; seed++) {
    const month = makeMonth(seed);
    const books = page(month.books, "books"), portal = page(month.portal, "portal");
    const { cases, safe } = checkBills(books, portal, MODEL);
    const count = (side: "books" | "portal"): number => new Set(cases.flatMap((c) => (c[side] ? [c[side].id] : []))).size;
    assert.equal(count("books"), books.bills.length + books.repeats.length);
    assert.equal(count("portal"), portal.bills.length);
    assert.equal(books.repeats.length > 0, month.twice.size > 0, `month ${seed}`);
    const onPortal = portal.bills.filter((b) => b.available && !b.isNote).reduce((sum, b) => sum + b.tax, 0);
    assert.ok(safe <= onPortal + 1, `month ${seed}: never more than the portal shows`);
    for (const c of cases) assert.ok(c.books?.isNote || c.portal?.isNote || (c.safe >= 0 && c.held >= 0), c.id);
  }
});

test("suppliers are listed once, with a message in both languages", () => {
  const chase = suppliersToChase(check([bill("books", { number: "7" }), bill("books", { number: "8", taxable: 500 }), bill("books", { number: "9", gstin: "24AAPFU0939F1Z1", taxable: 100 })], []).cases);
  assert.equal(chase.length, 1);
  assert.equal(chase[0]!.stuck, 1_908);
  const english = messageFor(chase[0]!, "en"), hindi = messageFor(chase[0]!, "hi");
  assert.match(english, /These 3 bills[\s\S]*Bill 7, 5 Nov 2026: GST ₹1,800[\s\S]*₹1,908 of our GST credit is stuck/);
  assert.match(hindi, /3 बिल[\s\S]*बिल 7, 5 नवंबर 2026[\s\S]*₹1,908/);
});

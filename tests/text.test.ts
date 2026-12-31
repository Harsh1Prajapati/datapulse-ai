import assert from "node:assert/strict";
import { test } from "node:test";
import { checkDigit, isGstin, looksLikeGstin, stateOf } from "../src/core/gstin.ts";
import { alike, dayMonthSwapped, edits, exactRupees, plainNumber, sameName, serialOf, toDate, toNumber } from "../src/core/text.ts";

test("numbers are read the way Indian files write them", () => {
  const cases: [string | number, number | null][] = [["1,23,456.50", 123456.5], ["₹ 450", 450], ["Rs. 1,000", 1000], ["(450.25)", -450.25], ["-12", -12], ["450 Cr", 450], [18, 18], ["", null], ["INV-42", null], ["12/11/2026", null], ["-", null]];
  for (const [given, want] of cases) assert.equal(toNumber(given), want, String(given));
});

test("dates are read with the day first", () => {
  for (const given of ["05/11/2026", "5-11-2026", "05.11.26", "5-Nov-26", "5 November 2026", "2026-11-05", "2026-11-05T10:30:00", 46331, new Date(Date.UTC(2026, 10, 5))])
    assert.equal(toDate(given), "2026-11-05", String(given));
  for (const given of ["31/02/2026", "11/25/2026", "INV-42", "", 42, "05/11/1996"]) assert.equal(toDate(given), "", String(given));
});

test("the serial is found inside any bill number", () => {
  const cases = { "INV/2026-27/0042": "42", "26-27/042": "42", "GST/42/26-27": "42", "2627/0042": "42", "SP/2026/42": "42", "42": "42", "INV-OO42": "42", "2026": "2026", "AB112604": "112604", "CASH": "" };
  for (const [given, want] of Object.entries(cases)) assert.equal(serialOf(given), want, given);
});

test("signs, spaces and leading zeros do not make a bill number different", () => {
  assert.equal(plainNumber("INV/2026-27/0042"), plainNumber("inv 2026 27 42"));
  assert.equal(plainNumber("SP-00042"), "SP42");
  assert.notEqual(plainNumber("INV-42"), plainNumber("INV-420"));
});

test("likeness of texts and names", () => {
  assert.equal(edits("4215", "4251"), 1);
  assert.equal(edits("ABC", ""), 3);
  assert.equal(alike("", ""), 0);
  assert.equal(sameName("Sunrise Packaging Pvt Ltd", "M/S SUNRISE PACKAGING PRIVATE LIMITED"), 1);
  assert.ok(sameName("Sunrise Packaging", "Balaji Steel") < 0.2);
  assert.ok(dayMonthSwapped("2026-11-05", "2026-05-11"));
  assert.ok(!dayMonthSwapped("2026-11-11", "2026-11-11"));
});

test("a GSTIN is checked by its last digit", () => {
  assert.equal(checkDigit("27AAPFU0939F1Z"), "V");
  assert.ok(isGstin("27AAPFU0939F1ZV"));
  assert.ok(!isGstin("27AAPFU0993F1ZV"), "two digits swapped");
  assert.ok(looksLikeGstin("27aapfu0939f1zv "));
  assert.ok(!looksLikeGstin("INV/2026-27/0042"));
  assert.equal(stateOf("27AAPFU0939F1ZV"), "Maharashtra");
});

test("rupees use Indian commas", () => {
  assert.equal(exactRupees(123456.5), "₹1,23,456.50");
  assert.equal(exactRupees(-1000), "−₹1,000");
});

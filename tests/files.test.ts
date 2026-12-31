import assert from "node:assert/strict";
import { test } from "node:test";
import readExcelFile from "read-excel-file/node";
import writeExcelFile from "write-excel-file/node";
import { findLayout, missingFields } from "../src/core/columns.ts";
import { sheetsOf } from "../src/core/excel.ts";
import { billsIn, isReadable, openFile, withColumns } from "../src/core/open.ts";
import { readCsv, type Sheet } from "../src/core/read.ts";
import { checkBills } from "../src/core/result.ts";
import { makeMonth } from "../src/core/sample.ts";
import type { Rows } from "../src/core/types.ts";
import { bytes, MODEL, noExcel, SUPPLIER } from "./help.ts";

const G = SUPPLIER;
const openText = (text: string) => openFile("file.csv", bytes(text), noExcel);
const sheets = (list: Record<string, Rows>) => (): Promise<Sheet[]> => Promise.resolve(Object.entries(list).map(([name, rows]) => ({ name, rows })));
const zip = new Uint8Array([0x50, 0x4b, 3, 4]).buffer;

test("CSV with quotes, line breaks in cells and other separators", () => {
  assert.deepEqual(readCsv('a,b\r\n"x, ""y""","1\n2"\n'), [["a", "b"], ['x, "y"', "1\n2"]]);
  assert.deepEqual(readCsv("a;b;c\n1;2,5;3"), [["a", "b", "c"], ["1", "2,5", "3"]]);
});

test("a register with a heading above and a total below, as Tally writes it", async () => {
  const file = await openText(`My Shop,,,,,,,,\nPurchase Register,,,,,,,,\n1-Nov-26 to 30-Nov-26,,,,,,,,\nDate,Particulars,Voucher No.,Supplier Invoice No.,GSTIN/UIN,Gross Total,Purchase GST 18%,CGST,SGST
5-Nov-26,Sunrise Packaging,PUR/1,INV/42,${G},"11,800.00","10,000.00",900.00,900.00\n6-Nov-26,Sunrise Packaging,PUR/2,INV/43,${G},"2,360.00","2,000.00",180.00,180.00
7-Nov-26,Sunrise Packaging,PUR/3,INV/44,${G},"1,180.00","1,000.00",90.00,90.00\n,Grand Total,,,,"15,340.00","13,000.00","1,170.00","1,170.00"`);
  assert.equal(file.side, "books");
  assert.ok(isReadable(file));
  const { bills } = billsIn(file);
  assert.equal(bills.length, 3);
  const { number, date, taxable, tax, gstin } = bills[0]!;
  assert.deepEqual({ number, date, taxable, tax, gstin }, { number: "INV/42", date: "2026-11-05", taxable: 10_000, tax: 1_800, gstin: G });
});

test("other column names, and one column for all tax", async () => {
  const { bills } = billsIn(await openText(`Bill Date,Vendor Name,GST Identification Number (GSTIN),Bill Number,Sub Total,Total Tax Amount,Bill Total\n2026-11-05,Sunrise,${G},42,10000,1800,11800\n2026-11-06,Sunrise,${G},43,500,90,590`));
  assert.deepEqual(bills.map((b) => [b.number, b.taxable, b.tax, b.hasParts]), [["42", 10_000, 1_800, false], ["43", 500, 90, false]]);
});

test("the portal's own Excel file: two rows of titles, notes on a sheet of their own", async () => {
  const head: Rows = [["Goods and Services Tax - GSTR-2B"], ["GSTIN of supplier", "Trade/Legal name", "Invoice Details", null, null, null, "Place of supply", "Supply Attract Reverse Charge", "Taxable Value (₹)", "Tax Amount", null, null, null, "GSTR-1/IFF/GSTR-5 Period", "GSTR-1/IFF/GSTR-5 Filing Date", "ITC Availability", "Reason"],
    [null, null, "Invoice number", "Invoice type", "Invoice Date", "Invoice Value(₹)", null, null, null, "Integrated Tax(₹)", "Central Tax(₹)", "State/UT Tax(₹)", "Cess(₹)"]];
  const row = (n: string, taxable: number, itc = "Yes"): Rows[number] => [G, "SUNRISE PACKAGING", n, "Regular", "05/11/2026", taxable * 1.18, "Maharashtra", "No", taxable, 0, taxable * 0.09, taxable * 0.09, 0, "Nov'26", "11/12/2026", itc, itc === "No" ? "POS and supplier state are same" : ""];
  const file = await openFile("2B.xlsx", zip, sheets({ "Read me": [["Help"], ["Text"]], B2B: [...head, row("INV/42", 10_000), row("INV/43", 500, "No")], B2BA: [...head, row("INV/40", 700)], "B2B-CDNR": [...head, row("CN/1", 1_000)] }));
  assert.equal(file.side, "portal");
  assert.deepEqual(file.unread, ["B2BA (1 row)"]);
  const { bills } = billsIn(file);
  assert.deepEqual(bills.map((b) => [b.number, b.date, b.taxable, b.tax, b.isNote, b.available]), [["INV/42", "2026-11-05", 10_000, 1_800, false, true], ["INV/43", "2026-11-05", 500, 90, false, false], ["CN/1", "2026-11-05", -1_000, -180, true, true]]);
  assert.equal(bills[1]!.reason, "POS and supplier state are same");
});

test("the portal's JSON file, with either way of wrapping it", async () => {
  const docdata = { b2b: [{ ctin: G, trdnm: "SUNRISE", supfildt: "11-12-2026", inv: [{ inum: "INV/42", dt: "05-11-2026", val: 11_800, itcavl: "Y", items: [{ txval: 6_000, cgst: 540, sgst: 540 }, { txval: 4_000, cgst: 360, sgst: 360 }] }, { inum: "INV/43", dt: "06-11-2026", val: 118, txval: 100, igst: 18, itcavl: "N", rsn: "P" }] }],
    cdnr: [{ ctin: G, trdnm: "SUNRISE", nt: [{ ntnum: "CN/1", typ: "C", dt: "07-11-2026", val: 118, txval: 100, igst: 18, itcavl: "Y" }] }], b2ba: [{ ctin: G, inv: [{ inum: "INV/40" }] }] };
  for (const json of [{ data: { docdata } }, docdata]) {
    const file = await openFile("2b.json", bytes(JSON.stringify(json)), noExcel);
    assert.equal(file.side, "portal");
    assert.deepEqual(file.unread, ["B2BA (1 row)"]);
    assert.deepEqual(billsIn(file).bills.map((b) => [b.number, b.taxable, b.tax, b.available]), [["INV/42", 10_000, 1_800, true], ["INV/43", 100, 18, false], ["CN/1", -100, -18, true]]);
  }
});

test("one bill on several lines is added up, a line typed twice is not", async () => {
  const { bills, repeats } = billsIn(await openText(`Date,Supplier,GSTIN,Invoice No,Taxable,IGST\n05/11/2026,Sunrise,${G},42,600,108\n05/11/2026,Sunrise,${G},42,400,72\n05/11/2026,Sunrise,${G},0042,600,108`));
  assert.deepEqual(bills.map((b) => [b.taxable, b.tax, b.rows]), [[1_000, 180, [2, 3]]]);
  assert.deepEqual(repeats.map((r) => r.bill.rows), [[4]]);
});

test("unclear columns can be chosen by hand", async () => {
  const file = await openText(`A,B,C,D,E\n05/11/2026,${G},42,1000,180\n06/11/2026,${G},43,500,90`);
  assert.ok(!isReadable(file));
  assert.deepEqual(missingFields(file.pages[0]!.layout.columns), ["number", "tax", "taxable"]);
  const fixed = withColumns(file, 0, { date: 0, gstin: 1, number: 2, taxable: 3, tax: 4 });
  assert.ok(isReadable(fixed));
  assert.deepEqual(billsIn(fixed).bills.map((b) => [b.number, b.tax]), [["42", 180], ["43", 90]]);
});

test("files that cannot be used say why", async () => {
  const opened = (data: ArrayBuffer) => openFile("x", data, noExcel);
  await assert.rejects(opened(bytes("")), /empty/);
  await assert.rejects(opened(bytes("%PDF-1.7")), /PDF/);
  await assert.rejects(opened(bytes('{"a": ')), /damaged/);
  await assert.rejects(opened(bytes('{"a": 1}')), /No supplier bills/);
  await assert.rejects(opened(bytes("Name,City\nAsha,Pune")), /No list of bills/);
  await assert.rejects(opened(zip), /could not be opened/);
  await assert.rejects(opened(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]).buffer), /old .xls/);
});

test("text from older programs is decoded", async () => {
  const text = `Date,Supplier,GSTIN,Invoice No,Taxable,IGST\n05/11/2026,Café Rao,${G},42,600,108\n05/11/2026,Rao,${G},43,60,10.8`;
  const wide = new Uint8Array([0xff, 0xfe, ...[...text].flatMap((c) => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8])]);
  const old = new Uint8Array([...text].map((c) => c.charCodeAt(0)));
  for (const data of [wide, old]) assert.equal(billsIn(await openFile("x.csv", data.buffer, noExcel)).bills[0]!.supplier, "Café Rao");
});

test("the result goes to Excel and can be read again", async () => {
  const month = makeMonth(3);
  const page = (rows: Rows, side: "books" | "portal") => billsIn({ name: "", side, unread: [], pages: [{ sheet: { name: "", rows }, layout: findLayout(rows)! }] });
  const { cases } = checkBills(page(month.books, "books"), page(month.portal, "portal"), MODEL);
  const stream = await writeExcelFile(sheetsOf(cases) as never).toStream();
  const read = await readExcelFile(stream as never);
  assert.deepEqual([read[0]!.sheet, read[1]!.sheet], ["Summary", "Claim now"]);
  assert.equal(read.slice(1).reduce((sum, s) => sum + s.data.length - 1, 0), cases.length);
});

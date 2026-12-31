/** Finds which column holds what. Every billing program names its columns differently, so names and contents both count. */
import { cleanGstin, looksLikeGstin } from "./gstin.ts";
import { toDate, toNumber, toText } from "./text.ts";
import type { Cell, Rows } from "./types.ts";

export const FIELDS = ["gstin", "supplier", "number", "date", "taxable", "igst", "cgst", "sgst", "cess", "tax", "total", "item", "kind", "available", "reason"] as const;
export type Field = (typeof FIELDS)[number];
export type Columns = Partial<Record<Field, number>>;

export const FIELD_NAMES: Record<Field, string> = {
  gstin: "Supplier GSTIN", supplier: "Supplier name", number: "Bill number", date: "Bill date", taxable: "Amount before tax",
  igst: "IGST", cgst: "CGST", sgst: "SGST", cess: "Cess", tax: "Total tax", total: "Bill total", item: "What was bought",
  kind: "Bill or credit note", available: "Credit available", reason: "Reason",
};

/** Words in a column name that speak for a field, and words that speak against it. */
const NAMES: Record<Field, [RegExp, RegExp?]> = {
  gstin: [/gstin|gst ?(no|num|reg)|uin/, /recipient|buyer|our/],
  supplier: [/supplier|vendor|party|trade|legal|particulars|seller|ledger|name/, /gst|number|\bno\b|inv|bill|date|item|period|type/],
  number: [/(inv|bill|doc|note|ref|vch|voucher).*(no|num|#|id)|^(inv|bill|invoice)$/, /gst|date|value|type|irn|sr|serial/],
  date: [/date|^dt$|dated/, /filing|irn|due|gstr|pay|entry/],
  taxable: [/taxable|assessable|before tax|base|net (amount|value)|basic|^amount$/, /tax (amount|rate)$|cgst|igst/],
  igst: [/igst|integrated/, /\brate\b|%/],
  cgst: [/cgst|central/, /\brate\b|%/],
  sgst: [/sgst|utgst|state/, /\brate\b|%|place|supply|name|code/],
  cess: [/cess/, /\brate\b|%/],
  tax: [/total (tax|gst)|(tax|gst) (amount|amt|total|value)|^(gst|tax|itc|input tax credit)$/, /\brate\b|%|taxable|integrated|central|state|cess|igst|cgst|sgst|invoice value/],
  total: [/(inv|bill|invoice|gross|grand|total|doc|note).*(value|amount|amt|total)|^total$|gross/, /tax|gst|before|net/],
  item: [/item|description|narration|expense|goods|product|category|purpose|hsn desc/, /date|value|amount/],
  kind: [/(type|kind)/, /supply|gst type/],
  available: [/itc avail|credit avail|eligib/],
  reason: [/reason|remark/],
};

export interface Layout {
  /** Index of the first row with a bill in it. */
  first: number;
  titles: string[];
  columns: Columns;
}

const isBillRow = (row: Cell[]): boolean =>
  row.some((cell) => looksLikeGstin(toText(cell))) && row.filter((cell) => toNumber(cell) !== null).length > 0 ||
  row.some((cell) => toDate(cell)) && row.filter((cell) => toNumber(cell) !== null).length > 1;

const share = (cells: Cell[], test: (cell: Cell) => boolean): number => {
  const full = cells.filter((cell) => toText(cell));
  return full.length ? full.filter(test).length / full.length : 0;
};

export function findLayout(rows: Rows): Layout | null {
  const first = rows.findIndex((row, i) => i > 0 && isBillRow(row));
  if (first < 0) return null;
  const width = Math.max(...rows.slice(0, first + 20).map((row) => row.length));
  const titles = Array.from({ length: width }, (_, c) => titleOf(rows, first, c));
  const sample = rows.slice(first, first + 200);
  const cells = titles.map((_, c) => sample.map((row) => row[c]));

  const content: Record<Field, (c: number) => number> = {
    gstin: (c) => 2.5 * share(cells[c]!, (x) => cleanGstin(toText(x)).length >= 13 && /[A-Z]{3}/i.test(toText(x))) - 1,
    date: (c) => 2 * share(cells[c]!, (x) => toDate(x) !== "") - 1,
    supplier: (c) => (share(cells[c]!, (x) => /[a-z]{3}/i.test(toText(x)) && !looksLikeGstin(toText(x))) > 0.7 ? 0.5 : -2),
    number: (c) => (share(cells[c]!, (x) => /\d/.test(toText(x)) && !toDate(x) && !looksLikeGstin(toText(x))) > 0.7 ? 0.3 : -2),
    item: (c) => (share(cells[c]!, (x) => /[a-z]{3}/i.test(toText(x))) > 0.6 ? 0 : -2),
    kind: () => 0, available: () => 0, reason: () => 0,
    taxable: amounts, igst: amounts, cgst: amounts, sgst: amounts, cess: amounts, tax: amounts, total: amounts,
  };
  function amounts(c: number): number {
    return cells[c]!.every((x) => !toText(x)) ? -0.5 : share(cells[c]!, (x) => toNumber(x) !== null || /^-+$/.test(toText(x))) > 0.8 ? 0.3 : -2;
  }

  const options: { field: Field; c: number; score: number }[] = [];
  for (const field of FIELDS) {
    titles.forEach((title, c) => {
      const [yes, no] = NAMES[field];
      const named = yes.test(title) && !no?.test(title);
      const strong = field === "gstin" || field === "date";
      // The supplier's own bill number is the one that counts, not the number the books gave it.
      const own = field === "number" ? (/supplier|vendor|party|\bref/.test(title) ? 0.5 : /inv|bill|doc/.test(title) ? 0.3 : 0) : 0;
      const score = (named ? 1 + own : 0) + content[field](c);
      if ((named && score > 0) || (strong && score > 0.8)) options.push({ field, c, score: score - c / 1000 });
    });
  }
  const columns: Columns = {};
  const used = new Set<number>();
  for (const { field, c } of options.sort((a, b) => b.score - a.score)) {
    if (columns[field] !== undefined || used.has(c)) continue;
    columns[field] = c;
    used.add(c);
  }
  return { first, titles: titles.map((t, c) => t || `column ${c + 1}`), columns: fillByArithmetic(columns, cells, used) };
}

/** The portal's Excel file has two rows of titles, one above the other. Both are joined. */
function titleOf(rows: Rows, first: number, c: number): string {
  const parts: string[] = [];
  for (let r = first - 1; r >= Math.max(0, first - 3) && parts.length < 2; r--) {
    const cell = toText(rows[r]![c]);
    if (cell && cell.length < 60 && rows[r]!.filter((x) => toText(x)).length > 1) parts.unshift(cell);
  }
  return parts.join(" ").toLowerCase().replace(/[^a-z0-9%#]+/g, " ").trim();
}

/** When a name is missing, the sums give the amounts away: before tax + tax = total. */
function fillByArithmetic(columns: Columns, cells: Cell[][], used: Set<number>): Columns {
  const value = (c: number | undefined, i: number): number => (c === undefined ? 0 : (toNumber(cells[c]![i]) ?? 0));
  const taxOf = (i: number): number =>
    columns.tax !== undefined && columns.igst === undefined && columns.cgst === undefined ? value(columns.tax, i)
      : value(columns.igst, i) + value(columns.cgst, i) + value(columns.sgst, i) + value(columns.cess, i);
  const free = cells.map((_, c) => c).filter((c) => !used.has(c) && share(cells[c]!, (x) => toNumber(x) !== null) > 0.8);
  const fits = (test: (i: number) => boolean): boolean => {
    const rows = cells[0]!.map((_, i) => i).filter((i) => taxOf(i) > 0);
    return rows.length > 2 && rows.filter(test).length > 0.8 * rows.length;
  };
  if (columns.taxable === undefined && columns.total !== undefined) {
    const c = free.find((f) => fits((i) => Math.abs(value(f, i) + taxOf(i) - value(columns.total, i)) < 2));
    if (c !== undefined) columns.taxable = c;
  }
  return columns;
}

/** What still has to be chosen by hand before the file can be used. */
export function missingFields(columns: Columns): Field[] {
  const need: Field[] = [];
  if (columns.gstin === undefined && columns.supplier === undefined) need.push("gstin");
  if (columns.number === undefined) need.push("number");
  if (columns.date === undefined) need.push("date");
  if (columns.tax === undefined && columns.igst === undefined && columns.cgst === undefined) need.push("tax");
  if (columns.taxable === undefined && columns.total === undefined) need.push("taxable");
  return need;
}

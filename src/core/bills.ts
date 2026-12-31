/** Makes bills out of rows, and joins the lines that belong to one bill. */
import type { Columns, Layout } from "./columns.ts";
import { cleanGstin } from "./gstin.ts";
import { plainNumber, toDate, toNumber, toText } from "./text.ts";
import type { Bill, Rows, Side } from "./types.ts";

const cents = (amount: number): number => Math.round(amount * 100) / 100;

export function readBills(rows: Rows, layout: Pick<Layout, "first" | "columns">, side: Side, sheet = ""): { bills: Bill[]; skipped: number[] } {
  const { columns: c } = layout;
  const bills: Bill[] = [], skipped: number[] = [];
  const noteSheet = /cdn|note/i.test(sheet);
  rows.slice(layout.first).forEach((row, index) => {
    if (!row.some((cell) => toText(cell))) return;
    const line = layout.first + index + 1;
    const text = (field: keyof Columns): string => (c[field] === undefined ? "" : toText(row[c[field]]));
    const amount = (field: keyof Columns): number => (c[field] === undefined ? 0 : (toNumber(row[c[field]]) ?? 0));
    const gstin = cleanGstin(text("gstin")), supplier = text("supplier"), number = text("number");
    if (/^(grand )?total/i.test(supplier || text("gstin") || toText(row[0])) || !(gstin || supplier) || !number) {
      if (gstin || number) skipped.push(line);
      return;
    }
    const hasParts = c.igst !== undefined || c.cgst !== undefined;
    let [igst, cgst, sgst, cess] = (["igst", "cgst", "sgst", "cess"] as const).map(amount) as [number, number, number, number];
    let tax = hasParts ? igst + cgst + sgst + cess : amount("tax");
    let taxable = c.taxable === undefined ? amount("total") - tax : amount("taxable");
    const isNote = tax < 0 || taxable < 0 || (/credit|cdn|\bcn\b|return/i.test(text("kind")) && !/debit/i.test(text("kind"))) || (noteSheet && !/debit/i.test(text("kind")));
    // A credit note lowers the credit, however the file writes it.
    [taxable, igst, cgst, sgst, cess, tax] = [taxable, igst, cgst, sgst, cess, tax].map((x) => cents(isNote ? -Math.abs(x) : x)) as [number, number, number, number, number, number];
    const available = c.available === undefined || !/^(n|no|not available|ineligible)\b/i.test(text("available"));
    bills.push({ id: `${side}-${sheet}-${line}`, side, rows: [line], gstin, supplier, number, date: c.date === undefined ? "" : toDate(row[c.date]),
      taxable, igst, cgst, sgst, cess, tax, hasParts, isNote, item: text("item"), available, reason: text("reason") });
  });
  return { bills, skipped };
}

const SUMS = ["taxable", "igst", "cgst", "sgst", "cess", "tax"] as const;

/**
 * One bill can take several lines, one per item or tax rate. A line that repeats an earlier one in every amount
 * is a bill typed twice. `repeats` has those lines.
 */
export function joinLines(bills: Bill[]): { bills: Bill[]; repeats: { bill: Bill; of: Bill }[] } {
  const joined = new Map<string, { whole: Bill; lines: Bill[] }>();
  const repeats: { bill: Bill; of: Bill }[] = [];
  for (const bill of bills) {
    const key = [bill.gstin || bill.supplier.toLowerCase(), plainNumber(bill.number), bill.isNote].join("|");
    const found = joined.get(key);
    if (!found) {
      joined.set(key, { whole: { ...bill }, lines: [bill] });
    } else if (found.lines.some((line) => line.taxable === bill.taxable && line.tax === bill.tax)) {
      repeats.push({ bill, of: found.whole });
    } else {
      found.lines.push(bill);
      found.whole.rows = [...found.whole.rows, ...bill.rows];
      for (const key of SUMS) found.whole[key] = cents(found.whole[key] + bill[key]);
      if (bill.item && !found.whole.item.includes(bill.item)) found.whole.item = [found.whole.item, bill.item].filter(Boolean).join(", ");
    }
  }
  return { bills: [...joined.values()].map((entry) => entry.whole), repeats };
}

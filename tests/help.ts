import trained from "../src/core/model.json" with { type: "json" };
import type { Model } from "../src/core/match.ts";
import type { Contents } from "../src/core/open.ts";
import type { Bill } from "../src/core/types.ts";

export const MODEL = trained as Model;
export const SUPPLIER = "27AAPFU0939F1ZV";
let count = 0;

/** A bill of ₹10,000 with 18% tax, unless told otherwise. */
export function bill(side: Bill["side"], change: Partial<Bill> = {}): Bill {
  const taxable = change.taxable ?? 10_000, tax = change.tax ?? Math.round(taxable * 18) / 100;
  return { id: `${side}${++count}`, side, rows: [count], gstin: SUPPLIER, supplier: "Sunrise Packaging", number: "INV/2026-27/0042", date: "2026-11-05",
    taxable, igst: 0, cgst: tax / 2, sgst: tax / 2, cess: 0, tax, hasParts: true, isNote: false, item: "Boxes", available: true, reason: "", ...change };
}
export const contents = (...bills: Bill[]): Contents => ({ bills, repeats: [], skipped: [] });
export const bytes = (text: string): ArrayBuffer => new Uint8Array(new TextEncoder().encode(text)).buffer;
export const noExcel = (): Promise<never> => Promise.reject(new Error("not an Excel file"));

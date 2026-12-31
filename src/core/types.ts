export type Side = "books" | "portal";

/** One bill or credit note, as one of the two files has it. Amounts are in rupees. */
export interface Bill {
  id: string;
  side: Side;
  /** Row numbers in the file. A bill typed on several lines has several. */
  rows: number[];
  gstin: string;
  supplier: string;
  number: string;
  /** Year-month-day, or empty when the file has no usable date. */
  date: string;
  taxable: number;
  igst: number;
  cgst: number;
  sgst: number;
  cess: number;
  /** All tax together. Some registers only have this and not the four parts. */
  tax: number;
  hasParts: boolean;
  isNote: boolean;
  item: string;
  /** False when the portal marks the credit as not available. */
  available: boolean;
  reason: string;
  /** Set on a bill that was carried over from an earlier check. */
  carried?: string;
}

export type Status = "ready" | "confirm" | "differs" | "waiting" | "missing" | "blocked" | "duplicate";

export interface Difference {
  what: string;
  books: string;
  portal: string;
}

/** One line of the result: a bill with its partner, or a bill without one. */
export interface Case {
  id: string;
  status: Status;
  books?: Bill;
  portal?: Bill;
  /** How sure the model is that both are the same bill, from 0 to 1. */
  chance: number;
  /** Reasons behind the match, strongest first. */
  why: string[];
  differences: Difference[];
  /** Tax in this case that can be claimed now. */
  safe: number;
  /** Tax in this case that cannot be claimed yet, or at all. */
  held: number;
  todo: string;
  hints: string[];
}

export type Cell = string | number | boolean | Date | null | undefined;
export type Rows = Cell[][];

export class FileError extends Error {}

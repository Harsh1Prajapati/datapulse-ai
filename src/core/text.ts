import type { Cell } from "./types.ts";

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAY = 86_400_000;

export const toText = (cell: Cell): string =>
  cell == null ? "" : cell instanceof Date ? isoDate(cell) : String(cell).replace(/\s+/g, " ").trim();

/** Reads 1,23,456.50 and ₹ 450 and (450) and 450 Cr. Gives null when the cell holds no number. */
export function toNumber(cell: Cell): number | null {
  if (typeof cell === "number") return Number.isFinite(cell) ? cell : null;
  let text = toText(cell);
  if (!text) return null;
  const negative = /^\(.*\)$/.test(text) || /^-/.test(text);
  text = text.replace(/^\(|\)$/g, "").replace(/^-/, "").replace(/^(₹|rs\.?|inr)\s*/i, "").replace(/\s*(cr|dr)\.?$/i, "").replace(/,/g, "").trim();
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(text)) return null;
  return negative ? -Number(text) : Number(text);
}

export const isoDate = (date: Date): string =>
  Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);

function fromParts(year: number, month: number, day: number): string {
  const full = year < 100 ? 2000 + year : year;
  const date = new Date(Date.UTC(full, month - 1, day));
  return full > 2016 && full < 2100 && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? isoDate(date) : "";
}

/** Reads 05/11/2026, 5-Nov-26, 2026-11-05 and the day numbers of Excel. The day comes first, as in India. */
export function toDate(cell: Cell): string {
  if (cell instanceof Date) return isoDate(cell);
  if (typeof cell === "number") return cell > 42_000 && cell < 73_000 ? isoDate(new Date(Date.UTC(1899, 11, 30) + Math.floor(cell) * DAY)) : "";
  const text = toText(cell).toLowerCase();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[t ].*)?$/.exec(text);
  if (m) return fromParts(+m[1]!, +m[2]!, +m[3]!);
  m = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4}|\d{2})$/.exec(text);
  if (m) return fromParts(+m[3]!, +m[2]!, +m[1]!);
  m = /^(\d{1,2})[-/. ]?([a-z]{3})[a-z]*[-/., ]*(\d{4}|\d{2})$/.exec(text);
  return m && MONTHS.includes(m[2]!) ? fromParts(+m[3]!, MONTHS.indexOf(m[2]!) + 1, +m[1]!) : "";
}

export const daysApart = (a: string, b: string): number => Math.abs(Date.parse(a) - Date.parse(b)) / DAY;

/** 05/11 typed as 11/05. */
export const dayMonthSwapped = (a: string, b: string): boolean =>
  a !== b && a.slice(0, 4) === b.slice(0, 4) && a.slice(5, 7) === b.slice(8, 10) && a.slice(8, 10) === b.slice(5, 7);

/** Edits needed to turn one text into the other; two swapped neighbours count as one edit. */
export function edits(a: string, b: string): number {
  if (a === b) return 0;
  let before: number[] = [], last = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      let best = Math.min(last[j]! + 1, row[j - 1]! + 1, last[j - 1]! + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) best = Math.min(best, before[j - 2]! + 1);
      row.push(best);
    }
    [before, last] = [last, row];
  }
  return last[b.length]!;
}

export const alike = (a: string, b: string): number =>
  a || b ? 1 - edits(a, b) / Math.max(a.length, b.length) : 0;

/** Bill number without spaces, signs and zeros in front of a run of digits. */
export const plainNumber = (number: string): string =>
  number.toUpperCase().replace(/[^0-9A-Z]+/g, " ").trim().split(" ").map((part) => part.replace(/(^|[A-Z])0+(?=\d)/g, "$1")).join("");

/**
 * The part of a bill number that counts up: 42 in INV/2026-27/0042.
 * Years such as 2026-27, 26-27 and 2627 are left out, unless nothing else is there.
 */
export function serialOf(number: string): string {
  const parts = number.toUpperCase().replace(/O(?=\d)|(?<=\d)O/g, "0").match(/\d+/g) ?? [];
  const isYear = (part: string, next: string | undefined, last: string | undefined): boolean =>
    /^20[12]\d$/.test(part) || /^(20)?(1\d|2\d)(1\d|2\d)$/.test(part) && Number(part.slice(-2)) === Number(part.slice(-4, -2)) + 1 ||
    /^[12]\d$/.test(part) && (Number(next) === Number(part) + 1 || Number(last?.slice(-2)) === Number(part) - 1);
  const rest = parts.filter((part, i) => !isYear(part, parts[i + 1], parts[i - 1]));
  return (rest.at(-1) ?? parts.at(-1) ?? "").replace(/^0+(?=\d)/, "");
}

const COMPANY = /\b(pvt|private|ltd|limited|llp|m\/s|messrs|co|company|and|the|india|traders?|enterprises?|industries|agency|agencies)\b/g;
const words = (name: string): string[] => name.toLowerCase().replace(/[^a-z0-9 /]/g, " ").replace(COMPANY, " ").split(/[ /]+/).filter((w) => w.length > 1);

/** How much of the shorter name is found in the longer one, from 0 to 1. */
export function sameName(a: string, b: string): number {
  let [short, long] = [words(a), words(b)];
  if (short.length > long.length) [short, long] = [long, short];
  if (!short.length) return 0;
  return short.reduce((sum, word) => sum + Math.max(0, ...long.map((other) => alike(word, other)).filter((x) => x > 0.7)), 0) / short.length;
}

const RUPEES = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const PAISE = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const rupees = (amount: number): string => (amount < 0 ? "−₹" : "₹") + RUPEES.format(Math.abs(Math.round(amount)));
export const exactRupees = (amount: number): string =>
  Number.isInteger(amount) ? rupees(amount) : (amount < 0 ? "−₹" : "₹") + PAISE.format(Math.abs(amount));
export const plural = (count: number, word: string): string => `${RUPEES.format(count)} ${word}${count === 1 ? "" : "s"}`;
export const niceDate = (iso: string): string =>
  iso ? new Date(iso + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "";
export const monthName = (month: string): string =>
  new Date(month + "-01T00:00:00Z").toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });

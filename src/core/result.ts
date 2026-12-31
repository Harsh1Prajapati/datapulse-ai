/** Sorts every bill into what can be claimed now, what is stuck and with whom, and what to leave alone. */
import { isGstin, panOf, stateOf } from "./gstin.ts";
import { matchBills, reasonsFor, RUPEE, SURE, type Answers, type Match, type Model } from "./match.ts";
import type { Contents } from "./open.ts";
import { exactRupees, niceDate, plainNumber } from "./text.ts";
import type { Bill, Case, Difference, Status } from "./types.ts";

export const STATUSES: Status[] = ["ready", "confirm", "differs", "waiting", "missing", "blocked", "duplicate"];

export interface Result {
  cases: Case[];
  /** Tax to claim now. */
  safe: number;
  /** Tax that is in the books, whether or not the portal knows about it. */
  inBooks: number;
}

const differ = (a: number, b: number): boolean => Math.abs(a - b) > RUPEE;
const cents = (amount: number): number => Math.round(amount * 100) / 100;

/** Things the law often gives no credit for, section 17(5). A word in the bill cannot decide it, so it is only a hint. */
const OFTEN_BLOCKED = /\b(restaurant|catering|caterers?|lunch|dinner|meals?|club|gym|fitness|spa|salon|beauty|motor car|car (hire|rental|purchase|lease)|health insurance|life insurance|mediclaim|construction|civil work)\b/i;

/** The last day to claim a bill: 30 November after the end of its financial year, section 16(4). */
export function lastDay(date: string): string {
  if (!date) return "";
  const [year, month] = [Number(date.slice(0, 4)), Number(date.slice(5, 7))];
  return `${month > 3 ? year + 1 : year}-11-30`;
}

function differencesOf(book: Bill, portal: Bill): Difference[] {
  const found: Difference[] = [];
  const add = (what: string, books: string, other: string): void => void found.push({ what, books: books || "none", portal: other || "none" });
  if (book.gstin !== portal.gstin) add("GSTIN", book.gstin, portal.gstin);
  if (plainNumber(book.number) !== plainNumber(portal.number)) add("Bill number", book.number, portal.number);
  if (book.date !== portal.date) add("Date", niceDate(book.date), niceDate(portal.date));
  if (differ(book.taxable, portal.taxable)) add("Amount before tax", exactRupees(book.taxable), exactRupees(portal.taxable));
  if (book.hasParts && portal.hasParts && differ(book.igst, portal.igst)) add("IGST", exactRupees(book.igst), exactRupees(portal.igst));
  if (book.hasParts && portal.hasParts && differ(book.cgst + book.sgst, portal.cgst + portal.sgst))
    add("CGST and SGST", exactRupees(cents(book.cgst + book.sgst)), exactRupees(cents(portal.cgst + portal.sgst)));
  if (differ(book.tax, portal.tax) && (!book.hasParts || !portal.hasParts)) add("Tax", exactRupees(book.tax), exactRupees(portal.tax));
  return found;
}

/** Mistakes that one bill shows on its own. */
export function hintsFor(bill: Bill): string[] {
  const hints: string[] = [];
  if (bill.side === "books") {
    if (!bill.gstin) hints.push("There is no GSTIN on this bill in your books.");
    else if (!isGstin(bill.gstin)) hints.push(`${bill.gstin} is not a real GSTIN. It has a typing mistake, because its last digit does not fit the rest.`);
    if (!bill.date) hints.push("There is no usable date on this bill in your books.");
  }
  if (bill.hasParts && differ(bill.cgst, bill.sgst)) hints.push("CGST and SGST must be equal, and here they are not.");
  if (OFTEN_BLOCKED.test(`${bill.item} ${bill.supplier}`)) hints.push("Credit on this kind of purchase is often blocked by section 17(5). Ask your accountant.");
  return hints;
}

const headsDiffer = (book: Bill, portal: Bill): boolean =>
  book.hasParts && portal.hasParts && !differ(book.tax, portal.tax) && differ(book.igst, portal.igst);

function matched(match: Match, model: Model): Case {
  const { book, portal, chance } = match;
  const differences = differencesOf(book, portal);
  const base = { id: book.id, books: book, portal, chance, why: chance === 1 ? ["You said they are the same bill"] : reasonsFor(match, model), differences, hints: [...new Set([...hintsFor(book), ...hintsFor(portal)])] };
  const lower = Math.abs(portal.tax) < Math.abs(book.tax) ? portal.tax : book.tax;
  if (!portal.available) return { ...base, status: "blocked", safe: 0, held: portal.tax, todo: portal.reason ? `The portal gives no credit for it: ${portal.reason}.` : "The portal gives no credit for this bill." };
  if (chance < SURE || match.rival) {
    return { ...base, status: "confirm", safe: 0, held: lower,
      todo: match.rival ? `Bill ${match.rival.number} on the portal fits almost as well. Look at the paper bill and say which one it is.` : "Look at the paper bill. Are these the same?" };
  }
  if (headsDiffer(book, portal)) {
    const word = (bill: Bill): string => (bill.igst ? "IGST" : "CGST and SGST");
    return { ...base, status: "differs", safe: 0, held: lower, todo: `The supplier filed it with ${word(portal)}, your books have ${word(book)}. Look at the paper bill before you claim it. If your books are right, the supplier has to correct the return.` };
  }
  if (differ(book.tax, portal.tax)) {
    const gap = cents(Math.abs(book.tax - portal.tax));
    const more = Math.abs(book.tax) > Math.abs(portal.tax);
    return { ...base, status: "differs", safe: lower, held: gap, todo: more
      ? `Claim ${exactRupees(portal.tax)} now. The other ${exactRupees(gap)} is only in your books. If the paper bill agrees with you, the supplier has to correct the return.`
      : `Claim ${exactRupees(book.tax)} now. The supplier filed ${exactRupees(gap)} more than your books show. Look at the paper bill and correct your books if they are wrong.` };
  }
  const fix = differences.filter((d) => d.what !== "Date").map((d) => (d.what === "GSTIN" ? "GSTIN" : d.what.toLowerCase()));
  return { ...base, status: "ready", safe: portal.tax, held: 0, todo: fix.length ? `Claim it, and correct the ${fix.join(" and the ")} in your books.` : "Claim it." };
}

function alone(bill: Bill): Case {
  const hints = hintsFor(bill);
  const base = { id: bill.id, chance: 0, why: [], differences: [], hints };
  if (bill.side === "books") {
    // A credit note lowers the credit even when the supplier is late with it.
    if (bill.isNote) return { ...base, books: bill, status: "waiting", safe: bill.tax, held: 0, todo: "This credit note is only in your books. It is taken off your credit to be careful." };
    const wrong = bill.gstin && !isGstin(bill.gstin);
    return { ...base, books: bill, status: "waiting", safe: 0, held: bill.tax, todo: wrong ? "Correct the GSTIN in your books first, then check again." : "The supplier has not filed this bill. Do not claim it yet, and ask them to file it." };
  }
  if (!bill.available) return { ...base, portal: bill, status: "blocked", safe: 0, held: bill.tax, todo: bill.reason ? `The portal gives no credit for it: ${bill.reason}.` : "The portal gives no credit for this bill." };
  if (bill.isNote) return { ...base, portal: bill, status: "missing", safe: bill.tax, held: 0, todo: "The supplier filed a credit note that your books do not have. It is taken off your credit. Enter it in your books." };
  return { ...base, portal: bill, status: "missing", safe: 0, held: bill.tax, todo: "Find the paper bill and enter it, then the credit is yours. If you never bought this, reject it on the GST portal." };
}

const keyOf = (bill: Bill): string => `${bill.gstin}|${plainNumber(bill.number)}|${bill.taxable}`;

export function checkBills(books: Contents, portal: Contents, model: Model, answers: Answers = {}, kept: Bill[] = []): Result {
  const have = new Set(books.bills.map(keyOf));
  const mine = [...books.bills, ...kept.filter((bill) => !have.has(keyOf(bill)))];
  const { matches } = matchBills(mine, portal.bills, model, answers);
  const taken = new Set(matches.flatMap((match) => [match.book.id, match.portal.id]));
  const cases = [
    ...matches.map((match) => matched(match, model)),
    ...[...mine, ...portal.bills].filter((bill) => !taken.has(bill.id)).map(alone),
    ...books.repeats.map(({ bill, of }): Case => ({ id: bill.id, status: "duplicate", books: bill, chance: 1, why: [], differences: [], safe: 0, held: bill.tax, hints: [],
      todo: `Row ${bill.rows[0]} repeats row ${of.rows[0]} of your file. Delete one, or its credit is claimed twice.` })),
  ];
  cases.sort((a, b) => STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status) || Math.abs(b.held || b.safe) - Math.abs(a.held || a.safe));
  const sum = (values: number[]): number => cents(values.reduce((total, value) => total + value, 0));
  return { cases, safe: sum(cases.map((c) => c.safe)), inBooks: sum([...books.bills, ...books.repeats.map((r) => r.bill)].map((bill) => bill.tax)) };
}

export interface Chase {
  gstin: string;
  supplier: string;
  state: string;
  cases: Case[];
  /** Tax that is stuck because of this supplier. */
  stuck: number;
}

/** Whom to call, the largest amount first. */
export function suppliersToChase(cases: Case[]): Chase[] {
  const found = new Map<string, Chase>();
  for (const one of cases) {
    const bill = one.books;
    const portalIsLower = one.status === "differs" && bill && one.portal && Math.abs(one.portal.tax) < Math.abs(bill.tax);
    if (!bill || bill.isNote || !(one.status === "waiting" || portalIsLower)) continue;
    const key = isGstin(bill.gstin) ? panOf(bill.gstin) : bill.supplier.toLowerCase();
    const entry = found.get(key) ?? { gstin: bill.gstin, supplier: bill.supplier || bill.gstin, state: stateOf(bill.gstin), cases: [], stuck: 0 };
    entry.cases.push(one);
    entry.stuck = cents(entry.stuck + one.held);
    found.set(key, entry);
  }
  return [...found.values()].sort((a, b) => b.stuck - a.stuck);
}

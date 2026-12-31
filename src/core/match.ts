/**
 * Decides which bill in the books is which bill on the portal.
 * A small trained model gives every likely pair a chance, and the pairs are then taken in order of that chance.
 */
import { panOf } from "./gstin.ts";
import { alike, dayMonthSwapped, daysApart, edits, exactRupees, plainNumber, sameName, serialOf } from "./text.ts";
import type { Bill } from "./types.ts";

export const SIGNALS = ["sameGstin", "samePan", "nearGstin", "nameLike", "numberSame", "serialSame", "numberLike",
  "amountSame", "amountClose", "taxSame", "sameDay", "dateClose", "daySwapped", "amountRare"] as const;
export type Signal = (typeof SIGNALS)[number];
export interface Model {
  bias: number;
  weights: Record<Signal, number>;
}

/** Above SURE a pair is taken as it is. Between ASK and SURE a person has to say yes. */
export const SURE = 0.9;
export const ASK = 0.35;
export const RUPEE = 1.01;

interface Known {
  plain: string;
  serial: string;
}
const known = new WeakMap<Bill, Known>();
function knownOf(bill: Bill): Known {
  let entry = known.get(bill);
  if (!entry) known.set(bill, (entry = { plain: plainNumber(bill.number), serial: serialOf(bill.number) }));
  return entry;
}

const closeness = (a: number, b: number): number => {
  const gap = Math.abs(a - b);
  return gap <= RUPEE ? 1 : Math.max(0, 1 - gap / Math.max(Math.abs(a), Math.abs(b)) / 0.1);
};

/** Every signal is a number from 0 to 1. `twins` is how many bills on the portal have this supplier and amount. */
export function signalsOf(book: Bill, portal: Bill, twins = 1): number[] {
  const b = knownOf(book), p = knownOf(portal);
  const sameGstin = book.gstin !== "" && book.gstin === portal.gstin;
  const samePan = !sameGstin && book.gstin.length === 15 && panOf(book.gstin) === panOf(portal.gstin);
  const nearGstin = !sameGstin && !samePan && book.gstin !== "" && edits(book.gstin, portal.gstin) <= 2;
  const numberSame = b.plain === p.plain;
  const serialSame = !numberSame && b.serial !== "" && b.serial === p.serial;
  const amountSame = Math.abs(book.taxable - portal.taxable) <= RUPEE;
  const days = book.date && portal.date ? daysApart(book.date, portal.date) : null;
  return [
    +sameGstin, +samePan, +nearGstin,
    sameGstin ? 0 : sameName(book.supplier, portal.supplier),
    +numberSame,
    serialSame ? Math.min(1, b.serial.length / 3) : 0,
    numberSame || serialSame ? 0 : Math.max(alike(b.plain, p.plain), 0.9 * alike(b.serial, p.serial)),
    +amountSame,
    amountSame ? 0 : closeness(book.taxable, portal.taxable),
    +(Math.abs(book.tax - portal.tax) <= RUPEE),
    +(days === 0),
    days ? Math.exp(-days / 10) : 0,
    +(days !== null && dayMonthSwapped(book.date, portal.date)),
    amountSame ? 1 / twins : 0,
  ];
}

export function chanceOf(model: Model, signals: number[]): number {
  const score = SIGNALS.reduce((sum, name, i) => sum + model.weights[name] * signals[i]!, model.bias);
  return 1 / (1 + Math.exp(-score));
}

export interface Pair {
  book: Bill;
  portal: Bill;
  signals: number[];
  chance: number;
}

const supplierOf = (bill: Bill): string => (bill.gstin.length === 15 ? panOf(bill.gstin) : bill.supplier.toLowerCase());

/** Pairs that are worth a look: same company, same amount of tax, or same number. */
export function likelyPairs(books: Bill[], portal: Bill[]): Omit<Pair, "chance">[] {
  const index = new Map<string, Bill[]>();
  const twins = new Map<string, number>();
  const put = (key: string, bill: Bill): void => void (index.get(key)?.push(bill) ?? index.set(key, [bill]));
  const twinKey = (gstin: string, bill: Bill): string => `${gstin}|${Math.round(bill.taxable)}`;
  for (const bill of portal) {
    put("pan" + supplierOf(bill), bill);
    put("tax" + Math.round(bill.tax), bill);
    put("no" + knownOf(bill).plain, bill);
    twins.set(twinKey(bill.gstin, bill), (twins.get(twinKey(bill.gstin, bill)) ?? 0) + 1);
  }
  return books.flatMap((book) => {
    const tax = Math.round(book.tax);
    const keys = ["pan" + supplierOf(book), "tax" + tax, "tax" + (tax - 1), "tax" + (tax + 1), "no" + knownOf(book).plain];
    const found = new Set(keys.flatMap((key) => index.get(key) ?? []).filter((bill) => bill.isNote === book.isNote));
    return [...found].map((bill) => ({ book, portal: bill, signals: signalsOf(book, bill, twins.get(twinKey(bill.gstin, bill)) ?? 1) }));
  });
}

export interface Match extends Pair {
  /** Another free bill on the portal fits almost as well. */
  rival?: Bill;
}

/** Yes and no answers from the person who knows the bills. Keys come from `pairKey`. */
export type Answers = Record<string, boolean>;
export const pairKey = (book: Bill, portal: Bill): string =>
  [book, portal].map((b) => [b.gstin || b.supplier, b.number, b.date].join("~")).join(" = ");

export function matchBills(books: Bill[], portal: Bill[], model: Model, answers: Answers = {}): { matches: Match[]; pairs: Pair[] } {
  const pairs = likelyPairs(books, portal).map((pair) => {
    const answer = answers[pairKey(pair.book, pair.portal)];
    return { ...pair, chance: answer === undefined ? chanceOf(model, pair.signals) : +answer };
  }).filter((pair) => pair.chance >= ASK).sort((a, b) => b.chance - a.chance);

  const taken = new Set<string>(), matches: Match[] = [];
  for (const pair of pairs) {
    if (taken.has(pair.book.id) || taken.has(pair.portal.id)) continue;
    taken.add(pair.book.id).add(pair.portal.id);
    const rival = pair.chance === 1 ? undefined
      : pairs.find((other) => other.book === pair.book && other.portal !== pair.portal && !taken.has(other.portal.id) && pair.chance - other.chance < 0.05);
    matches.push(rival ? { ...pair, rival: rival.portal } : pair);
  }
  return { matches, pairs };
}

/** The reasons for a match in words, the ones that counted most first. */
export function reasonsFor({ book, portal, signals }: Pick<Pair, "book" | "portal" | "signals">, model: Model): string[] {
  const days = book.date && portal.date ? daysApart(book.date, portal.date) : 0;
  const words: Record<Signal, string> = {
    sameGstin: "Same GSTIN", samePan: "Same company, GSTIN of another state", nearGstin: "GSTIN differs by a letter or two",
    nameLike: "Same supplier name", numberSame: "Same bill number", serialSame: `Both bill numbers end in ${serialOf(portal.number)}`,
    numberLike: "Bill numbers are close", amountSame: "Same amount", amountClose: `Amounts are ${exactRupees(Math.abs(book.taxable - portal.taxable))} apart`,
    taxSame: "Same tax", sameDay: "Same date", dateClose: `Dates are ${days} ${days === 1 ? "day" : "days"} apart`,
    daySwapped: "Day and month are swapped", amountRare: "No other bill of this supplier has this amount",
  };
  const least: Partial<Record<Signal, number>> = { nameLike: 0.6, numberLike: 0.6, amountClose: 0.5, dateClose: 0.5, amountRare: 1 };
  return SIGNALS.map((name, i) => ({ name, value: signals[i]!, push: signals[i]! * model.weights[name] }))
    .filter(({ name, value, push }) => value >= (least[name] ?? 0.01) && push > 0.2)
    .filter(({ name }, _, all) => name !== "dateClose" || !all.some((other) => other.name === "daySwapped"))
    .sort((a, b) => b.push - a.push).slice(0, 5).map(({ name }) => words[name]);
}

/** One small step of training on an answer. The weights stay near the trained ones. */
export function learn(model: Model, trained: Model, signals: number[], same: boolean, step = 0.3): Model {
  const miss = (same ? 1 : 0) - chanceOf(model, signals);
  const weights = { ...model.weights };
  SIGNALS.forEach((name, i) => {
    const moved = weights[name] + step * miss * signals[i]!;
    weights[name] = Math.min(trained.weights[name] + 1, Math.max(trained.weights[name] - 1, moved));
  });
  return { bias: model.bias, weights };
}

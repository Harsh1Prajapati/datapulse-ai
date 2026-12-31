/**
 * Makes up a month of purchase bills as two files: the books of a shop, with typing mistakes, and the list on the portal.
 * The website uses it as the example, the tests use it, and the model learns from it. No real business is in it:
 * the fourth letter of a PAN names the kind of owner, and X is not one of them.
 */
import { checkDigit } from "./gstin.ts";
import type { Rows } from "./types.ts";

export type Random = () => number;
export function randomFrom(seed: number): Random {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** How often each thing goes wrong, as a share of all bills. */
export interface Trouble {
  number: number;
  date: number;
  amount: number;
  gstin: number;
  notFiled: number;
  notInBooks: number;
  typedTwice: number;
  severalLines: number;
  wrongHead: number;
  /** Mistakes the model never saw in training. Only used to test it. */
  unseen: number;
}
export const USUAL: Trouble = { number: 0.5, date: 0.16, amount: 0.07, gstin: 0.05, notFiled: 0.08, notInBooks: 0.05, typedTwice: 0.02, severalLines: 0.06, wrongHead: 0.015, unseen: 0 };

interface Supplier {
  name: string;
  gstin: string;
  item: string;
  rate: number;
  low: number;
  high: number;
  bills: number;
  /** Same amount every time, such as rent. */
  fixed: boolean;
  format: (serial: number, month: number) => string;
  serial: number;
}

const FIRST = ["Shree Ganesh", "Laxmi", "Om Sai", "Mahavir", "Krishna", "Balaji", "Sunrise", "National", "Bharat", "Royal", "Metro", "Patel", "Gupta", "Sharma", "Jain", "Kaveri", "Narmada", "Sahyadri", "Deccan", "Western", "Apex", "Reliable", "Perfect", "Modern", "Star", "Global", "Unity", "Everest", "Konark", "Nilgiri"];
const TRADES: [string, string, number, number, number][] = [
  ["Packaging", "Boxes and tape", 18, 2_000, 40_000], ["Textiles", "Cloth", 5, 8_000, 90_000], ["Electricals", "Wires and switches", 18, 1_500, 35_000],
  ["Stationers", "Office paper", 18, 400, 6_000], ["Hardware", "Fittings", 18, 900, 22_000], ["Transport", "Freight", 5, 1_200, 18_000],
  ["Foods", "Dry fruits and snacks", 5, 3_000, 45_000], ["Computers", "Laptop and printer parts", 18, 4_000, 80_000], ["Chemicals", "Cleaning liquid", 18, 1_000, 15_000],
  ["Plastics", "Containers", 18, 2_500, 30_000], ["Printers", "Labels and bills", 18, 800, 14_000], ["Steel", "Racks", 18, 9_000, 1_20_000],
];
const ENDINGS = ["Traders", "Enterprises", "Pvt Ltd", "& Co", "Agency", "Industries", "LLP", "& Sons"];
const STATES = ["27", "27", "27", "27", "27", "24", "29", "07", "33"];
export const SHOP = "27AABXS4821K1Z" + checkDigit("27AABXS4821K1Z");

const pick = <T>(random: Random, from: readonly T[]): T => from[Math.floor(random() * from.length)]!;
const between = (random: Random, low: number, high: number): number => low + Math.floor(random() * (high - low + 1));
const pad = (n: number, width: number): string => String(n).padStart(width, "0");
const letter = (random: Random): string => String.fromCharCode(65 + Math.floor(random() * 26));

function gstinFor(random: Random, state: string, name: string): string {
  const pan = letter(random) + letter(random) + letter(random) + "X" + name[0]!.toUpperCase() + pad(between(random, 1000, 9999), 4) + letter(random);
  const start = state + pan + "1Z";
  return start + checkDigit(start);
}

function makeSuppliers(random: Random, count: number, year: number): Supplier[] {
  const names = new Set<string>();
  const short = `${year % 100}-${(year + 1) % 100}`, long = `${year}-${(year + 1) % 100}`;
  return Array.from({ length: count }, () => {
    const [trade, ...usual] = pick(random, TRADES);
    let [item, rate, low, high] = usual;
    const newName = (): string => `${pick(random, FIRST)} ${trade} ${pick(random, ENDINGS)}`;
    let name = newName();
    while (names.has(name)) name = newName();
    names.add(name);
    const fixed = random() < 0.12;
    if (fixed) [item, rate, low, high] = [pick(random, ["Shop rent", "Internet", "Security guard", "Software", "Staff lunch, restaurant"]), 18, 1_000, 40_000];
    const initials = name.split(" ").slice(0, 2).map((w) => w[0]).join("");
    const formats: Supplier["format"][] = [
      (n) => `INV/${long}/${pad(n, 4)}`, (n) => `${initials}/${short}/${n}`, (n) => `${initials}-${pad(n, 5)}`, (n) => String(n),
      (n) => `${long}/${pad(n, 3)}`, (n, m) => `${initials}${pad(m, 2)}${pad(n, 4)}`, (n) => `GST/${n}/${short}`, (n) => `${short}-T-${pad(n, 4)}`,
    ];
    return { name, gstin: gstinFor(random, pick(random, STATES), name), item, rate, low, high, fixed, bills: 1 + Math.floor(random() ** 2 * 9), format: pick(random, formats), serial: between(random, 3, 4_800) };
  });
}

const swapDigits = (random: Random, text: string): string => {
  const at = [...text].map((_, i) => i).filter((i) => /\d/.test(text[i]!) && /\d/.test(text[i + 1] ?? "") && text[i] !== text[i + 1]);
  if (!at.length) return text;
  const i = pick(random, at);
  return text.slice(0, i) + text[i + 1] + text[i] + text.slice(i + 2);
};
const wrongDigit = (random: Random, text: string): string => {
  const at = [...text].map((_, i) => i).filter((i) => /\d/.test(text[i]!));
  const i = pick(random, at);
  return random() < 0.4 && text.length > 3 ? text.slice(0, i) + text.slice(i + 1) : text.slice(0, i) + ((Number(text[i]) + between(random, 1, 9)) % 10) + text.slice(i + 1);
};

function mistypeNumber(random: Random, number: string, serial: number): string {
  const r = random();
  if (r < 0.4) return String(serial);
  if (r < 0.52) return number.replace(/[/-]/g, "");
  if (r < 0.64) return number.replace(/[/-]/g, () => pick(random, ["-", " ", "/"]));
  if (r < 0.72) return pick(random, ["INV ", "Bill-", "No. ", "TI/"]) + serial;
  if (r < 0.78) return number.replace(/0/, "O");
  if (r < 0.89) return swapDigits(random, number);
  return wrongDigit(random, number);
}

function unseenNumber(random: Random, number: string, serial: number, month: number): string {
  const name = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"][month - 1];
  return pick(random, [`${number}/A`, `${name}-${serial}`, `${serial} dt ${month}`, number.replace(/8/, "B").replace(/1/, "I"), `${number} (${serial})`]);
}

const day = (year: number, month: number, d: number): string => new Date(Date.UTC(year, month - 1, d)).toISOString().slice(0, 10);
const indian = (iso: string): string => iso.split("-").reverse().join("/");
const cents = (n: number): number => Math.round(n * 100) / 100;

export interface Month {
  books: Rows;
  portal: Rows;
  /** Row in the books file → row in the portal file. Row 1 is the title row. */
  truth: Map<number, number>;
  /** Rows in the books that repeat an earlier row. */
  twice: Set<number>;
}

const BOOK_TITLES = ["Date", "Particulars", "GSTIN/UIN", "Voucher No.", "Supplier Invoice No.", "Narration", "Taxable Value", "IGST", "CGST", "SGST", "Gross Total"];
const PORTAL_TITLES = ["GSTIN of supplier", "Trade/Legal name", "Invoice number", "Invoice type", "Invoice Date", "Invoice Value(₹)", "Taxable Value (₹)", "Integrated Tax(₹)", "Central Tax(₹)", "State/UT Tax(₹)", "Cess(₹)", "ITC Availability", "Reason"];

export function makeMonth(seed: number, { suppliers: count = 24, trouble = USUAL, year = 2026, month = 11 } = {}): Month {
  const random = randomFrom(seed);
  const chance = (share: number): boolean => random() < share;
  const startYear = month > 3 ? year : year - 1;
  const suppliers = makeSuppliers(random, count, startYear);
  const lines: { row: (string | number)[]; portal: number; twice: boolean }[] = [];
  const portal: Rows = [];

  for (const supplier of suppliers) {
    const fixedAmount = between(random, supplier.low / 100, supplier.high / 100) * 100;
    let date = between(random, 1, 6);
    for (let n = 0; n < supplier.bills; n++) {
      supplier.serial += between(random, 1, 14);
      date = Math.min(28, date + between(random, 0, 7));
      const isNote = chance(0.03);
      const taxable = supplier.fixed ? fixedAmount : cents(between(random, supplier.low, supplier.high) * (isNote ? 0.2 : 1) + (chance(0.4) ? between(random, 1, 99) / 100 : 0));
      const number = (isNote ? "CN/" : "") + supplier.format(supplier.serial, month);
      const sameState = supplier.gstin.startsWith(SHOP.slice(0, 2));
      const heads = (amount: number, inState: boolean): [number, number, number] => {
        const tax = cents((amount * supplier.rate) / 100);
        return inState ? [0, cents(tax / 2), cents(tax / 2)] : [tax, 0, 0];
      };
      const iso = day(year, month, date);
      const filed = !chance(trouble.notFiled), booked = !filed || !chance(trouble.notInBooks);

      let portalRow = -1;
      if (filed) {
        const shown = chance(trouble.amount / 4) ? cents(taxable * pick(random, [0.9, 0.5, 0.1])) : taxable;
        const [i, c, s] = heads(shown, chance(trouble.wrongHead) ? !sameState : sameState);
        const blocked = chance(0.02);
        portalRow = portal.push([supplier.gstin, supplier.name.toUpperCase(), number, isNote ? "Credit note" : "Regular", indian(iso).replaceAll("/", "-"), cents(shown + i + c + s), shown, i, c, s, 0, blocked ? "No" : "Yes", blocked ? "Place of supply and supplier are in the same state, the buyer is in another" : ""]);
      }
      if (!booked) continue;

      const typedNumber = chance(trouble.unseen) ? unseenNumber(random, number, supplier.serial, month) : chance(trouble.number) ? mistypeNumber(random, number, supplier.serial) : number;
      let typedDate = iso;
      if (chance(trouble.date)) {
        const r = random();
        typedDate = r < 0.35 ? day(year, month, date + pick(random, [-2, -1, 1, 2])) : r < 0.6 && date <= 12 ? day(year, date, month) : r < 0.95 ? day(year, month, Math.min(28, date + between(random, 3, 12))) : "";
      }
      let typed = taxable;
      if (chance(trouble.amount)) typed = chance(0.5) ? Math.round(taxable) + pick(random, [0, 0, 1, -1]) : Number(swapDigits(random, String(taxable)));
      let gstin = supplier.gstin;
      if (chance(trouble.gstin)) {
        const r = random();
        gstin = r < 0.5 ? gstin.slice(0, 2) + swapDigits(random, gstin.slice(2)) : r < 0.8 ? gstinOfBranch(random, gstin) : "";
      }
      const parts = chance(trouble.severalLines) && typed > 200 ? [cents(Math.round(typed * 0.6)), cents(typed - Math.round(typed * 0.6))] : [typed];
      const twice = chance(trouble.typedTwice);
      for (const [index, amount] of [...parts, ...(twice ? parts : [])].entries()) {
        const [i, c, s] = heads(amount, sameState);
        const sign = isNote ? -1 : 1;
        lines.push({ row: [typedDate ? indian(typedDate) : "", supplier.name, gstin, `PUR-${pad(lines.length + 1, 4)}`, typedNumber, supplier.item, sign * amount, sign * i, sign * c, sign * s, cents(sign * (amount + i + c + s))], portal: portalRow, twice: index >= parts.length });
      }
    }
  }
  lines.sort((a, b) => String(a.row[0]).slice(0, 2).localeCompare(String(b.row[0]).slice(0, 2)));
  const truth = new Map<number, number>(), twice = new Set<number>();
  lines.forEach((line, i) => {
    if (line.twice) twice.add(i + 2);
    else if (line.portal > 0) truth.set(i + 2, line.portal + 1);
  });
  return { books: [BOOK_TITLES, ...lines.map((line) => line.row)], portal: [PORTAL_TITLES, ...portal], truth, twice };
}

/** The same company, registered in another state. */
function gstinOfBranch(random: Random, gstin: string): string {
  const start = pick(random, ["24", "29", "06", "36"].filter((state) => state !== gstin.slice(0, 2))) + gstin.slice(2, 14);
  return start + checkDigit(start);
}

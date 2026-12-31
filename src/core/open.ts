/** Opens a file, finds the bills in it and says what was left out. */
import { joinLines, readBills } from "./bills.ts";
import { findLayout, missingFields, type Columns, type Layout } from "./columns.ts";
import { readFile, type Sheet } from "./read.ts";
import { plural } from "./text.ts";
import { FileError, type Bill, type Side } from "./types.ts";

export interface Page {
  sheet: Sheet;
  layout: Layout;
}
export interface Opened {
  name: string;
  side: Side;
  pages: Page[];
  /** Parts of the file with bills in them that are not checked here. */
  unread: string[];
}

const PORTAL_SHEET = /^b2b$|^b2b[- ]?cdnr$|^gstr-?2b$/i;
const PORTAL_TITLE = /itc avail|gstr 1 .*(period|filing)|filing date|applicable % of tax/;

export async function openFile(name: string, data: ArrayBuffer, readExcel: (data: ArrayBuffer) => Promise<Sheet[]>): Promise<Opened> {
  const pages: Page[] = [], unread: string[] = [];
  const sheets = await readFile(name, data, readExcel);
  const fromPortal = sheets.some((sheet) => PORTAL_SHEET.test(sheet.name.trim()));
  for (const sheet of sheets) {
    const layout = findLayout(sheet.rows);
    if (!layout) continue;
    if (fromPortal && !PORTAL_SHEET.test(sheet.name.trim())) unread.push(`${sheet.name} (${plural(sheet.rows.length - layout.first, "row")})`);
    else pages.push({ sheet, layout });
  }
  if (!pages.length) throw new FileError("No list of bills was found in this file. It needs one row per bill, with the bill number, the date and the tax.");
  if (!fromPortal && pages.length > 1) {
    pages.sort((a, b) => b.sheet.rows.length - a.sheet.rows.length);
    unread.push(...pages.splice(1).map((page) => `${page.sheet.name} (${plural(page.sheet.rows.length - page.layout.first, "row")})`));
  }
  const portal = fromPortal || pages[0]!.layout.titles.some((title) => PORTAL_TITLE.test(title));
  return { name, side: portal ? "portal" : "books", pages, unread };
}

export const isReadable = (file: Opened): boolean => file.pages.every((page) => !missingFields(page.layout.columns).length);

export const withColumns = (file: Opened, page: number, columns: Columns): Opened =>
  ({ ...file, pages: file.pages.map((p, i) => (i === page ? { ...p, layout: { ...p.layout, columns } } : p)) });

export interface Contents {
  bills: Bill[];
  repeats: { bill: Bill; of: Bill }[];
  /** Row numbers that look like a bill but have no number or no supplier. */
  skipped: number[];
}

export function billsIn(file: Opened): Contents {
  const read = file.pages.map(({ sheet, layout }) => readBills(sheet.rows, layout, file.side, file.pages.length > 1 ? sheet.name : ""));
  return { ...joinLines(read.flatMap((page) => page.bills)), skipped: read.flatMap((page) => page.skipped) };
}

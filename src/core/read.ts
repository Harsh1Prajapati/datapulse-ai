/** Turns a file into rows: Excel, CSV, or the JSON file of the GST portal. */
import { FileError, type Cell, type Rows } from "./types.ts";

export interface Sheet {
  name: string;
  rows: Rows;
}
type ReadExcel = (data: ArrayBuffer) => Promise<Sheet[]>;

const MAX_BYTES = 25 * 1024 * 1024;

export async function readFile(name: string, data: ArrayBuffer, readExcel: ReadExcel): Promise<Sheet[]> {
  if (data.byteLength > MAX_BYTES) throw new FileError("This file is larger than 25 MB. Export one month at a time.");
  const start = new Uint8Array(data.slice(0, 4));
  if (start[0] === 0x50 && start[1] === 0x4b) {
    try {
      return (await readExcel(data)).filter((sheet) => sheet.rows.length > 1);
    } catch {
      throw new FileError("This Excel file could not be opened. Open it in Excel, save it again as .xlsx and retry.");
    }
  }
  if (start[0] === 0xd0 && start[1] === 0xcf) throw new FileError("This is an old .xls file. Open it in Excel and save it as .xlsx.");
  if (start[0] === 0x25 && start[1] === 0x50) throw new FileError("This is a PDF. Export the list as Excel or CSV instead.");
  const text = decode(data);
  if (!text.trim()) throw new FileError("This file is empty.");
  if (/^\s*[[{]/.test(text)) return readPortalJson(text);
  return [{ name, rows: readCsv(text) }];
}

function decode(data: ArrayBuffer): string {
  const start = new Uint8Array(data.slice(0, 2));
  if (start[0] === 0xff && start[1] === 0xfe) return new TextDecoder("utf-16le").decode(data);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(data);
  } catch {
    return new TextDecoder("windows-1252").decode(data);
  }
}

export function readCsv(text: string): Rows {
  const head = text.slice(0, 5000);
  const mark = [",", "\t", ";", "|"].reduce((best, m) => (head.split(m).length > head.split(best).length ? m : best));
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  const endCell = (): void => {
    row.push(cell);
    cell = "";
  };
  const endRow = (): void => {
    endCell();
    rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"' && !cell.trim()) {
      quoted = true;
      cell = "";
    } else if (c === mark) endCell();
    else if (c === "\n") endRow();
    else if (c !== "\r") cell += c;
  }
  if (cell || row.length) endRow();
  return rows;
}

type Json = Record<string, unknown>;
const list = (value: unknown): Json[] => (Array.isArray(value) ? value.filter((x): x is Json => !!x && typeof x === "object") : []);

/** Column names are chosen so that the same column finder works for every kind of file. */
const HEAD = ["GSTIN of supplier", "Trade/Legal name", "Invoice number", "Invoice type", "Invoice date", "Invoice value", "Taxable value",
  "Integrated tax", "Central tax", "State/UT tax", "Cess", "ITC availability", "Reason"];

function readPortalJson(text: string): Sheet[] {
  let json: Json;
  try {
    json = JSON.parse(text) as Json;
  } catch {
    throw new FileError("This JSON file is damaged. Download it again from the GST portal.");
  }
  const data = (json.data ?? json) as Json;
  const docs = (data.docdata ?? data) as Json;
  const rows: Rows = [];
  for (const [table, isNote] of [["b2b", false], ["cdnr", true]] as const) {
    for (const supplier of list(docs[table])) {
      for (const doc of list(supplier[isNote ? "nt" : "inv"])) {
        const items = list(doc.items).map((item) => (item.itm_det ?? item) as Json);
        const sum = (key: string): Cell => (doc[key] as Cell) ?? items.reduce((total, item) => total + Number(item[key] ?? 0), 0);
        rows.push([supplier.ctin as Cell, supplier.trdnm as Cell, (doc.inum ?? doc.ntnum) as Cell, isNote ? (doc.typ === "D" ? "Debit note" : "Credit note") : "Regular",
          doc.dt as Cell, doc.val as Cell, sum("txval"), sum("igst"), sum("cgst"), sum("sgst"), sum("cess"), doc.itcavl as Cell, doc.rsn as Cell]);
      }
    }
  }
  if (!rows.length) throw new FileError("No supplier bills were found in this JSON file. Use the GSTR-2B file from the GST portal.");
  // Amended bills and imports are in tables of their own. They are named in the result, not checked.
  const others = Object.entries(docs).filter(([table, value]) => !["b2b", "cdnr"].includes(table) && list(value).length)
    .map(([table, value]) => ({ name: table.toUpperCase(), rows: [HEAD, ...list(value).map((entry): Cell[] => [entry.ctin as Cell, "", "1", "", "", 1])] }));
  return [{ name: "GSTR-2B", rows: [HEAD, ...rows] }, ...others];
}

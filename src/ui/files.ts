/** Reading and writing Excel files in the browser. Both libraries load only when they are needed. */
import type { Sheet } from "../core/read.ts";
import { sheetsOf } from "../core/excel.ts";
import { makeMonth } from "../core/sample.ts";
import type { Case, Rows } from "../core/types.ts";

export async function readExcel(data: ArrayBuffer): Promise<Sheet[]> {
  const { default: read } = await import("read-excel-file/browser");
  return (await read(data)).map((one) => ({ name: one.sheet, rows: one.data as unknown as Rows }));
}

export async function saveResult(cases: Case[]): Promise<void> {
  const { default: write } = await import("write-excel-file/browser");
  await write(sheetsOf(cases) as never).toFile("gst-credit-check.xlsx");
}

/** The month that the example shows. */
export const EXAMPLE = 2027;

export async function saveExampleFiles(): Promise<void> {
  const { default: write } = await import("write-excel-file/browser");
  const { books, portal } = makeMonth(EXAMPLE);
  const cells = (rows: Rows): never => rows.map((row) => row.map((value) => (value === "" ? null : { value }))) as never;
  await write(cells(books)).toFile("example-purchase-register.xlsx");
  await write(cells(portal)).toFile("example-gstr-2b.xlsx");
}

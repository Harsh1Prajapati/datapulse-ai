/** The result as sheets for an Excel file, one per list. */
import type { Case, Status } from "./types.ts";

export const STATUS_NAMES: Record<Status, string> = {
  ready: "Claim now", confirm: "Say yes or no", differs: "Does not agree", waiting: "Not filed yet",
  missing: "Not in your books", blocked: "No credit", duplicate: "Entered twice",
};
export type ExcelCell = { value?: string | number | Date; type?: unknown; format?: string; fontWeight?: "bold" };

const TITLES = ["Supplier", "GSTIN", "Bill number", "Number on the portal", "Date", "Before tax", "Tax in books", "Tax on portal", "Claim now", "Held back", "What to do", "Notes"];

export function sheetsOf(cases: Case[]): { sheet: string; data: ExcelCell[][] }[] {
  const lists = (Object.keys(STATUS_NAMES) as Status[]).map((status) => [STATUS_NAMES[status], cases.filter((one) => one.status === status)] as const).filter(([, list]) => list.length);
  const title = (value: string): ExcelCell => ({ value, fontWeight: "bold" });
  const money = (value: number | undefined): ExcelCell => (value === undefined ? {} : { value, format: "#,##,##0.00" });
  const sum = (list: Case[], key: "safe" | "held"): number => Math.round(list.reduce((total, one) => total + one[key], 0) * 100) / 100;
  return [
    { sheet: "Summary", data: [["List", "Bills", "Claim now", "Held back"].map(title), ...lists.map(([name, list]) => [{ value: name }, { value: list.length }, money(sum(list, "safe")), money(sum(list, "held"))]),
      [title("Total"), { value: cases.length }, money(sum(cases, "safe")), money(sum(cases, "held"))]] },
    ...lists.map(([sheet, list]) => ({ sheet, data: [TITLES.map(title), ...list.map((one): ExcelCell[] => {
      const bill = (one.books ?? one.portal)!;
      return [{ value: bill.supplier }, { value: bill.gstin }, { value: one.books?.number ?? "" }, { value: one.portal?.number ?? "" }, { value: bill.date }, money(bill.taxable),
        money(one.books?.tax), money(one.portal?.tax), money(one.safe), money(one.held), { value: one.todo }, { value: one.hints.join(" ") }];
    })] })),
  ];
}

import { useMemo, useState } from "react";
import { STATUS_NAMES } from "../core/excel.ts";
import { STATUSES, suppliersToChase, type Result } from "../core/result.ts";
import { plural, rupees } from "../core/text.ts";
import type { Case, Status } from "../core/types.ts";
import { CaseRow } from "./CaseRow.tsx";
import { Chasing } from "./Chasing.tsx";

const PAGE = 60;
const EXPLAINED: Record<Status, string> = {
  ready: "These bills are in your books and on the portal with the same tax.",
  confirm: "These look like the same bill, but the model is not sure enough. Your answers teach it.",
  differs: "The bill is on both sides, but the tax is not the same. Only the smaller amount counts as safe.",
  waiting: "These are in your books, and the supplier has not filed them.",
  missing: "Suppliers filed these on your GSTIN, and your books do not have them.",
  blocked: "The portal itself says that these bills give no credit.",
  duplicate: "These lines repeat a bill that is already in your books.",
};

interface Props {
  result: Result;
  kept: number;
  onAnswer: (one: Case, same: boolean) => void;
  onKeep: () => void;
}

export function Report({ result, kept, onAnswer, onKeep }: Props) {
  const [view, setView] = useState<Status | "chase">("ready");
  const [limit, setLimit] = useState(PAGE);
  const chase = useMemo(() => suppliersToChase(result.cases), [result]);
  const groups = STATUSES.map((status) => {
    const cases = result.cases.filter((one) => one.status === status);
    return { status, cases, amount: cases.reduce((sum, one) => sum + (status === "ready" ? one.safe : one.held), 0) };
  }).filter((group) => group.cases.length);
  const current = groups.find((group) => group.status === view) ?? (view === "chase" ? undefined : groups[0]);
  const show = (next: Status | "chase"): void => {
    setView(next);
    setLimit(PAGE);
  };
  const whole = groups.reduce((sum, group) => sum + Math.max(0, group.amount), 0) || 1;
  const gap = result.inBooks - result.safe;
  const partly = result.cases.filter((one) => one.status === "differs" && one.safe > 0);

  return (
    <>
      <section className="sum" aria-label="Result">
        <div>
          <p className="sum-label">Claim now</p>
          <p className="sum-figure">{rupees(result.safe)}</p>
        </div>
        <p className="sum-text">
          Your books add up to {rupees(result.inBooks)}. {gap > 1 ? `${rupees(gap)} of that is not safe to claim yet.` : "The portal backs all of it."}
          {partly.length > 0 && ` The claim includes ${rupees(partly.reduce((sum, one) => sum + one.safe, 0))} from ${plural(partly.length, "bill")} where only the smaller amount counts.`}
        </p>
        <div className="bar" aria-hidden="true">
          {groups.filter((group) => group.amount > 0).map((group) => <i key={group.status} className={`is-${group.status}`} style={{ flexGrow: group.amount / whole }} />)}
        </div>
      </section>

      <nav className="tabs" aria-label="Lists of bills">
        {groups.map(({ status, cases, amount }) => (
          <button key={status} type="button" className={`is-${status}`} aria-pressed={current?.status === status} onClick={() => show(status)}>
            <span className="tab-name">{STATUS_NAMES[status]}</span>
            <span className="tab-count">{plural(cases.length, "bill")}, {rupees(amount)}</span>
          </button>
        ))}
        {chase.length > 0 && (
          <button type="button" className="is-chase" aria-pressed={view === "chase"} onClick={() => show("chase")}>
            <span className="tab-name">Ask suppliers</span>
            <span className="tab-count">{plural(chase.length, "message")} ready</span>
          </button>
        )}
      </nav>

      {!current ? <Chasing list={chase} /> : (
        <section aria-label={STATUS_NAMES[current.status]}>
          <p className="explained">{EXPLAINED[current.status]}</p>
          {current.status === "waiting" && (
            <p className="keep">
              {kept ? "Kept on this device. When you check next month, these bills are looked for again." : "Suppliers often file late. Keep these bills on this device, and next month's check looks for them too."}
              {!kept && <button type="button" className="quiet" onClick={onKeep}>Keep for next month</button>}
            </p>
          )}
          <div className="pages">
            <div className="pages-head" aria-hidden="true"><span>Your books</span><span>GST portal</span></div>
            <ol>{current.cases.slice(0, limit).map((one) => <CaseRow key={one.id} one={one} onAnswer={onAnswer} />)}</ol>
          </div>
          {current.cases.length > limit && <p className="more"><button type="button" className="quiet" onClick={() => setLimit(limit + 200)}>Show more ({current.cases.length - limit} left)</button></p>}
        </section>
      )}
    </>
  );
}

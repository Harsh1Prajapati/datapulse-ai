import { useState } from "react";
import { lastDay } from "../core/result.ts";
import { exactRupees, monthName, niceDate } from "../core/text.ts";
import type { Bill, Case, Status } from "../core/types.ts";
import { Thread } from "./Thread.tsx";

const NOTHING: Partial<Record<Status, string>> = { waiting: "Not on the portal", duplicate: "Already used above", missing: "Not in your books" };

interface Props {
  one: Case;
  onAnswer: (one: Case, same: boolean) => void;
}

export function CaseRow({ one, onAnswer }: Props) {
  const [open, setOpen] = useState(false);
  const asks = one.status === "confirm" && one.books && one.portal;
  const shown = open || asks;
  const bill = (one.books ?? one.portal)!;
  const due = one.held > 0 && one.status !== "blocked" ? lastDay(bill.date) : "";
  return (
    <li className={`case is-${one.status}`}>
      <button type="button" className="case-line" aria-expanded={Boolean(shown)} onClick={() => setOpen(!open)}>
        <Side bill={one.books} label="Your books" nothing={NOTHING[one.status]} />
        <Thread status={one.status} />
        <Side bill={one.portal} label="GST portal" nothing={NOTHING[one.status]} />
      </button>
      {shown && (
        <div className="case-more">
          <div className="case-do">
            <p className="todo">{one.todo}</p>
            {asks && (
              <p className="answers">
                <button type="button" className="main" onClick={() => onAnswer(one, true)}>Yes, same bill</button>
                <button type="button" className="quiet" onClick={() => onAnswer(one, false)}>No</button>
              </p>
            )}
            {one.hints.map((hint) => <p key={hint} className="hint">{hint}</p>)}
            {due && <p className="small">Last day to claim it: {niceDate(due)}.</p>}
            {one.books?.carried && <p className="small">Kept from your check of {monthName(one.books.carried)}.</p>}
          </div>
          {(one.differences.length > 0 || one.why.length > 0) && (
            <div className="case-why">
              {one.differences.length > 0 && (
                <table>
                  <thead><tr><th scope="col">Differs</th><th scope="col">Your books</th><th scope="col">GST portal</th></tr></thead>
                  <tbody>{one.differences.map((d) => <tr key={d.what}><th scope="row">{d.what}</th><td>{d.books}</td><td>{d.portal}</td></tr>)}</tbody>
                </table>
              )}
              {one.why.length > 0 && <p className="small"><b>{Math.min(99, Math.round(one.chance * 100))}% sure they are the same.</b> {one.why.join(". ")}.</p>}
            </div>
          )}
        </div>
      )}
    </li>
  );
}

function Side({ bill, label, nothing }: { bill?: Bill; label: string; nothing?: string }) {
  if (!bill) return <span className="side is-empty"><span className="side-label">{label}: </span>{nothing ?? "Nothing"}</span>;
  return (
    <span className="side">
      <span className="side-label">{label}: </span>
      <span className="side-name">{bill.supplier || bill.gstin}</span>
      <span className="side-number">{bill.number}{bill.date && <span className="side-date">{niceDate(bill.date)}</span>}</span>
      <span className="side-tax">{exactRupees(bill.tax)}</span>
    </span>
  );
}

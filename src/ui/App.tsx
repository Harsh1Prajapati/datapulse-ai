import { useMemo, useState } from "react";
import { findLayout } from "../core/columns.ts";
import { learn, pairKey, signalsOf, type Answers } from "../core/match.ts";
import { billsIn, isReadable, openFile, type Opened } from "../core/open.ts";
import { checkBills } from "../core/result.ts";
import { makeMonth } from "../core/sample.ts";
import { plural } from "../core/text.ts";
import { FileError, type Case, type Rows, type Side } from "../core/types.ts";
import { About } from "./About.tsx";
import { ColumnCheck } from "./ColumnCheck.tsx";
import { EXAMPLE, readExcel, saveResult } from "./files.ts";
import { Report } from "./Report.tsx";
import { Slot } from "./Slot.tsx";
import { FRESH, keepBills, keptBills, learned, saveLearned, TRAINED } from "./store.ts";
import { Tangle } from "./Tangle.tsx";

type Files = Partial<Record<Side, Opened>>;

const page = (side: Side, name: string, rows: Rows): Opened => ({ name, side, unread: [], pages: [{ sheet: { name, rows }, layout: findLayout(rows)! }] });
function exampleFiles(): Required<Files> {
  const { books, portal } = makeMonth(EXAMPLE);
  return { books: page("books", "Made-up purchase register", books), portal: page("portal", "Made-up GSTR-2B", portal) };
}
/** A few bills of the example for the start page: some that fit, and one of each kind that does not. */
function exampleCases(): Case[] {
  const files = exampleFiles();
  const { cases } = checkBills(billsIn(files.books), billsIn(files.portal), TRAINED);
  const plain = cases.filter((one) => !one.books?.isNote && !one.portal?.isNote);
  const typed = plain.filter((one) => one.status === "ready" && one.differences.some((d) => d.what === "Bill number"));
  const first = (status: Case["status"]): Case[] => plain.filter((one) => one.status === status).slice(0, 1);
  return [...typed.slice(0, 2), ...first("waiting"), ...typed.slice(2, 4), ...first("differs"), ...typed.slice(4, 5), ...first("missing")];
}

export function App() {
  const [files, setFiles] = useState<Files>({});
  const [example, setExample] = useState(false);
  const [answers, setAnswers] = useState<Answers>({});
  const [taught, setTaught] = useState(learned);
  const [kept, setKept] = useState(keptBills);
  const [justKept, setJustKept] = useState(0);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const shownCases = useMemo(exampleCases, []);

  const { books, portal } = files;
  const ready = books && portal && isReadable(books) && isReadable(portal);
  const unclear = [books, portal].some((file) => file && !isReadable(file));
  const read = useMemo(() => (ready ? { books: billsIn(books), portal: billsIn(portal) } : null), [ready, books, portal]);
  // Bills that were just kept must not come back into the check they came from.
  const [before] = useState(kept);
  const result = useMemo(() => read && checkBills(read.books, read.portal, example ? TRAINED : taught.model, answers, example ? [] : before), [read, example, taught, answers, before]);

  async function take(list: File[], side: Side): Promise<void> {
    if (!list.length) return;
    setBusy(true);
    setNote("");
    const next: Files = example ? {} : { ...files };
    try {
      for (const file of list.slice(0, 2)) {
        const opened = await openFile(file.name, await file.arrayBuffer(), readExcel);
        // A GSTR-2B file is known by its titles. Anything else goes where it was dropped, or to the side that is still free.
        const place = opened.side === "portal" ? "portal" : list.length > 1 ? "books" : side;
        if (place !== side && list.length === 1) setNote("That is a GSTR-2B file, so it was put on the GST portal side.");
        next[place] = { ...opened, side: place };
      }
      setFiles(next);
      setExample(false);
      setAnswers({});
      setJustKept(0);
    } catch (error) {
      setNote(error instanceof FileError ? error.message : "This file could not be read. Save it as .xlsx or .csv and try again.");
    } finally {
      setBusy(false);
    }
  }

  function answer(one: Case, same: boolean): void {
    setAnswers({ ...answers, [pairKey(one.books!, one.portal!)]: same });
    if (example) return;
    const next = { model: learn(taught.model, TRAINED, signalsOf(one.books!, one.portal!), same), answers: taught.answers + 1 };
    setTaught(next);
    saveLearned(next);
  }

  function keep(): void {
    if (!result) return;
    const waiting = result.cases.flatMap((one) => (one.status === "waiting" && one.books && !one.books.isNote ? [one.books] : []));
    const month = waiting.map((bill) => bill.date.slice(0, 7)).filter(Boolean).sort().at(-1) ?? "";
    const list = waiting.map((bill) => ({ ...bill, id: `kept-${bill.id}-${month}`, carried: bill.carried ?? month }));
    if (example) setNote("This is the made-up example, so nothing was kept. With your own files the bills stay on this device.");
    else if (keepBills(list)) {
      setKept(list);
      setJustKept(list.length);
    } else setNote("This browser does not allow storage, so the bills could not be kept.");
  }

  function clear(): void {
    setFiles({});
    setExample(false);
    setAnswers({});
    setNote("");
    setColumnsOpen(false);
    scrollTo(0, 0);
  }

  const unread = [...(books?.unread ?? []), ...(portal?.unread ?? [])];
  const skipped = (read?.books.skipped.length ?? 0) + (read?.portal.skipped.length ?? 0);

  return (
    <>
      <header className="top">
        <a href="./" className="logo" onClick={(event) => { event.preventDefault(); clear(); }}>
          <svg viewBox="0 0 34 20" aria-hidden="true"><path d="M1 4C17 4 17 16 33 16M1 16C17 16 17 4 33 4" /><circle cx="17" cy="10" r="4" /></svg>
          DataPulse AI
        </a>
        {result && (
          <p className="top-actions">
            <button type="button" className="quiet" onClick={() => void saveResult(result.cases)}>Save as Excel</button>
            <button type="button" className="quiet" onClick={clear}>Start again</button>
          </p>
        )}
      </header>

      <main>
        {!result && (
          <div className="intro">
            <h1>Know which GST credit is yours to claim, and who is holding up the rest</h1>
            <p>Your purchase register and the government's GSTR-2B never quite agree. Give both files, and AI pairs the bills even when they were typed differently.</p>
          </div>
        )}
        {example && <p className="banner">This is a made-up month of a shop, with the usual typing mistakes. <button type="button" className="link" onClick={clear}>Use your own files</button></p>}

        <div className={`slots${result ? " is-done" : ""}`}>
          <Slot side="books" file={books} busy={busy} onFiles={(list, side) => void take(list, side)} />
          <Slot side="portal" file={portal} busy={busy} onFiles={(list, side) => void take(list, side)} />
        </div>
        <div role="status" className="notes">
          {busy && <p>Reading the file…</p>}
          {note && <p>{note}</p>}
          {unread.length > 0 && <p>Not checked, look at these yourself: {unread.join(", ")}.</p>}
          {skipped > 0 && <p>{plural(skipped, "row")} without a bill number or supplier {skipped === 1 ? "was" : "were"} left out.</p>}
          {kept.length > 0 && !example && !justKept && (
            <p>{plural(kept.length, "unfiled bill")} from an earlier check {kept.length === 1 ? "is" : "are"} looked for too. <button type="button" className="link" onClick={() => { keepBills([]); setKept([]); location.reload(); }}>Forget {kept.length === 1 ? "it" : "them"}</button></p>
          )}
        </div>

        {(books || portal) && (
          <details className="columns-box" open={unclear || columnsOpen} onToggle={(event) => setColumnsOpen(event.currentTarget.open)}>
            <summary>How your files were read</summary>
            {[books, portal].map((file) => file && <ColumnCheck key={file.side} file={file} onChange={(next) => setFiles({ ...files, [next.side]: next })} />)}
          </details>
        )}

        {result ? <Report result={result} kept={justKept} onAnswer={answer} onKeep={keep} /> : (
          <>
            <p className="try">No files at hand? <button type="button" className="quiet" onClick={() => { setFiles(exampleFiles()); setExample(true); setNote(""); }}>Open a made-up month</button></p>
            <Tangle cases={shownCases} />
          </>
        )}
        {taught.answers > 0 && !example && (
          <p className="taught">The model has learned from {plural(taught.answers, "answer")} of yours. <button type="button" className="link" onClick={() => { setTaught(FRESH); saveLearned(FRESH); }}>Forget them</button></p>
        )}
        {!result && <About />}
      </main>
      <footer>
        <p>Made by <a href="https://harsh-prajapati-hp.vercel.app">Harsh Prajapati</a></p>
        <p><a href="https://github.com/Harsh1Prajapati/datapulse-ai">Source code</a></p>
      </footer>
    </>
  );
}

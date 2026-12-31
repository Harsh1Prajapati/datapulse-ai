import { useRef, useState, type DragEvent } from "react";
import { billsIn, isReadable, type Opened } from "../core/open.ts";
import { plural } from "../core/text.ts";
import type { Side } from "../core/types.ts";

const WORDS: Record<Side, { title: string; what: string; choose: string }> = {
  books: { title: "Your books", what: "Purchase register from Tally, Zoho, Busy or Excel", choose: "Choose purchase register" },
  portal: { title: "GST portal", what: "GSTR-2B as Excel or JSON", choose: "Choose GSTR-2B" },
};

interface Props {
  side: Side;
  file?: Opened;
  busy: boolean;
  onFiles: (files: File[], side: Side) => void;
}

export function Slot({ side, file, busy, onFiles }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const words = WORDS[side];
  const drop = (event: DragEvent): void => {
    event.preventDefault();
    setOver(false);
    onFiles([...event.dataTransfer.files], side);
  };
  return (
    <section className={`slot${over ? " is-over" : ""}${file ? " is-full" : ""}`} aria-label={words.title}
      onDragOver={(event) => { event.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
      <div>
        <h2>{words.title}</h2>
        <p>{file ? `${file.name}${isReadable(file) ? `, ${plural(billsIn(file).bills.length, "bill")}` : ""}` : words.what}</p>
      </div>
      <button type="button" className={file ? "quiet" : "main"} disabled={busy} onClick={() => input.current?.click()}>{file ? "Change" : words.choose}</button>
      <input ref={input} type="file" hidden multiple accept=".xlsx,.csv,.txt,.tsv,.json" aria-label={words.choose}
        onChange={(event) => { onFiles([...(event.target.files ?? [])], side); event.target.value = ""; }} />
    </section>
  );
}

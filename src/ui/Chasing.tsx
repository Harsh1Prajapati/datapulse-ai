import { useState } from "react";
import { messageFor, type Language } from "../core/message.ts";
import type { Chase } from "../core/result.ts";
import { plural, rupees } from "../core/text.ts";

/** Suppliers whose bills are missing or lower on the portal, each with a message that is ready to send. */
export function Chasing({ list }: { list: Chase[] }) {
  const [at, setAt] = useState(0);
  const [language, setLanguage] = useState<Language>("en");
  const [copied, setCopied] = useState("");
  const chase = list[Math.min(at, list.length - 1)];
  if (!chase) return <p className="nothing">No supplier is holding up your credit.</p>;
  const message = messageFor(chase, language);
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied("Copied");
    } catch {
      setCopied("Select the text and copy it yourself. This browser does not allow it.");
    }
  };
  const change = (action: () => void): void => {
    setCopied("");
    action();
  };
  return (
    <div className="chasing">
      <ol className="chase-list">
        {list.map((one, i) => (
          <li key={one.gstin + one.supplier}>
            <button type="button" aria-pressed={one === chase} onClick={() => change(() => setAt(i))}>
              <span className="side-name">{one.supplier}</span>
              <span className="side-tax">{rupees(one.stuck)}</span>
              <span className="side-number">{plural(one.cases.length, "bill")}{one.state && `, ${one.state}`}</span>
            </button>
          </li>
        ))}
      </ol>
      <div className="letter">
        <div className="switch" role="group" aria-label="Language of the message">
          <button type="button" aria-pressed={language === "en"} onClick={() => change(() => setLanguage("en"))}>English</button>
          <button type="button" aria-pressed={language === "hi"} lang="hi" onClick={() => change(() => setLanguage("hi"))}>हिन्दी</button>
        </div>
        <pre lang={language}>{message}</pre>
        <p className="answers">
          <button type="button" className="main" onClick={() => void copy()}>Copy message</button>
          <a className="quiet" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer">Open in WhatsApp</a>
          <span role="status">{copied}</span>
        </p>
      </div>
    </div>
  );
}

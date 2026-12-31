import type { Status } from "../core/types.ts";

/** What joins the two pages: a tied thread, a loose one, or one that ends in nothing. */
export function Thread({ status }: { status: Status }) {
  return (
    <svg className={`thread is-${status}`} viewBox="0 0 104 58" aria-hidden="true">
      {(status === "ready" || status === "blocked") && <path d="M0 29H104" />}
      {status === "confirm" && <path d="M0 29H104" strokeDasharray="6 6" />}
      {status === "differs" && <path d="M0 29H40L47 19M104 29H64L57 39" />}
      {(status === "waiting" || status === "duplicate") && <path d="M0 29H38C50 29 47 13 57 16C64 20 59 34 51 40" />}
      {status === "missing" && <path d="M104 29H66C54 29 57 13 47 16C40 20 45 34 53 40" />}
      {status === "ready" && <circle cx="52" cy="29" r="6" />}
    </svg>
  );
}

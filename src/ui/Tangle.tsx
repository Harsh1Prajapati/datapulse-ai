import { useEffect, useMemo, useRef, useState } from "react";
import { exactRupees } from "../core/text.ts";
import type { Bill, Case } from "../core/types.ts";

const ROW = 58;
const ease = (t: number): number => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const still = (): boolean => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The two lists of the example. The threads cross at first, then the right page is put in order. */
export function Tangle({ cases }: { cases: Case[] }) {
  const right = useMemo(() => cases.flatMap((one, row) => (one.portal ? [{ bill: one.portal, row }] : [])), [cases]);
  // Every third bill, over and over, mixes the right page in a way that is the same on each visit.
  const mixed = useMemo(() => right.map((_, i) => (i * 3 + 2) % right.length), [right]);
  const [progress, setProgress] = useState(() => (still() ? 1 : 0));
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (still() || !box.current) return;
    let frame = 0, begin = 0;
    const step = (now: number): void => {
      begin ||= now + 1300;
      const t = Math.min(1, Math.max(0, (now - begin) / 1500));
      setProgress(t);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      seen.disconnect();
      frame = requestAnimationFrame(step);
    }, { threshold: 0.4 });
    seen.observe(box.current);
    return () => {
      seen.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  const t = ease(progress);
  const y = (index: number): number => {
    const from = mixed[index]! * (cases.length / right.length);
    return (from + (right[index]!.row - from) * t) * ROW;
  };
  return (
    <div className="tangle" ref={box} style={{ height: cases.length * ROW }} aria-hidden="true">
      <div className="tangle-page">
        {cases.map((one, row) => one.books && <Line key={one.id} bill={one.books} status={one.status} top={row * ROW} />)}
      </div>
      <svg className="tangle-threads" viewBox={`0 0 100 ${cases.length * ROW}`} preserveAspectRatio="none">
        {cases.map((one, row) => {
          const index = right.findIndex((other) => other.row === row);
          const start = row * ROW + ROW / 2;
          if (!one.portal) return <path key={one.id} className="is-waiting" d={`M0 ${start}H38C48 ${start} 46 ${start - 16} 56 ${start - 13}C63 ${start - 9} 58 ${start + 6} 50 ${start + 12}`} />;
          const end = y(index) + ROW / 2;
          if (!one.books) return <path key={one.id} className="is-missing" d={`M100 ${end}H62C52 ${end} 54 ${end - 16} 44 ${end - 13}C37 ${end - 9} 42 ${end + 6} 50 ${end + 12}`} />;
          return <path key={one.id} className={`is-${one.status}`} d={`M0 ${start}C50 ${start} 50 ${end} 100 ${end}`} />;
        })}
      </svg>
      <div className="tangle-page">
        {right.map(({ bill, row }, index) => <Line key={bill.id} bill={bill} status={cases[row]!.status} top={y(index)} />)}
      </div>
    </div>
  );
}

const Line = ({ bill, status, top }: { bill: Bill; status: string; top: number }) => (
  <div className={`line is-${status}`} style={{ transform: `translateY(${top}px)` }}>
    <span className="line-name">{bill.supplier.toLowerCase()}</span>
    <span className="line-number">{bill.number}</span>
    <span className="line-tax">{exactRupees(Math.round(bill.tax))}</span>
  </div>
);

/** The little that stays on the device between visits: bills to look for next month, and what the answers taught the model. */
import trained from "../core/model.json";
import type { Model } from "../core/match.ts";
import type { Bill } from "../core/types.ts";

export const TRAINED = trained as Model;
export interface Learned {
  model: Model;
  answers: number;
}
export const FRESH: Learned = { model: TRAINED, answers: 0 };

const KEPT = "datapulse.waiting", LEARNED = "datapulse.learned";

function read<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? "null") as T | null) ?? fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown): boolean {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export const keptBills = (): Bill[] => read<Bill[]>(KEPT, []);
export const keepBills = (bills: Bill[]): boolean => write(KEPT, bills.length ? bills : null);
export const learned = (): Learned => {
  const saved = read<Learned>(LEARNED, FRESH);
  return Object.keys(saved.model?.weights ?? {}).join() === Object.keys(TRAINED.weights).join() ? saved : FRESH;
};
export const saveLearned = (value: Learned): boolean => write(LEARNED, value.answers ? value : null);

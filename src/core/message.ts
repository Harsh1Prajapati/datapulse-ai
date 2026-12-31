/** The message for a supplier whose bills are missing or wrong on the portal. */
import type { Chase } from "./result.ts";
import { exactRupees, niceDate } from "./text.ts";
import type { Case } from "./types.ts";

export type Language = "en" | "hi";

const hindiDate = (iso: string): string =>
  iso ? new Date(iso + "T00:00:00Z").toLocaleDateString("hi-IN-u-nu-latn", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "";

const line: Record<Language, (one: Case) => string> = {
  en: ({ books, portal }) => `• Bill ${books!.number}${books!.date ? `, ${niceDate(books!.date)}` : ""}: GST ${exactRupees(books!.tax)}${portal ? `, but the portal shows ${exactRupees(portal.tax)}` : ""}`,
  hi: ({ books, portal }) => `• बिल ${books!.number}${books!.date ? `, ${hindiDate(books!.date)}` : ""}: GST ${exactRupees(books!.tax)}${portal ? `, पर पोर्टल पर ${exactRupees(portal.tax)} है` : ""}`,
};

export function messageFor(chase: Chase, language: Language): string {
  const count = chase.cases.length, one = count === 1;
  const lines = chase.cases.slice(0, 20).map(line[language]);
  const rest = count - lines.length;
  if (language === "hi") {
    return [
      "नमस्ते,", "",
      one ? "आपका यह बिल हमारे GSTR-2B में नहीं है या रकम अलग है:" : `आपके ये ${count} बिल हमारे GSTR-2B में नहीं हैं या रकम अलग है:`, "",
      ...lines, ...(rest ? [`और ${rest} बिल`] : []), "",
      `इससे हमारा ${exactRupees(chase.stuck)} का GST क्रेडिट रुका हुआ है। कृपया इसे अपने अगले GSTR-1 में भरें या ठीक करें, और हमें बता दें।`, "", "धन्यवाद",
    ].join("\n");
  }
  return [
    "Hello,", "",
    one ? "This bill from you is missing from our GSTR-2B or has another amount there:" : `These ${count} bills from you are missing from our GSTR-2B or have other amounts there:`, "",
    ...lines, ...(rest ? [`and ${rest} more`] : []), "",
    `${exactRupees(chase.stuck)} of our GST credit is stuck because of this. Please file or correct ${one ? "it" : "them"} in your next GSTR-1 and let us know.`, "", "Thank you",
  ].join("\n");
}

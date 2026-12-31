import report from "../../model/report.json";
import { plural } from "../core/text.ts";
import { saveExampleFiles } from "./files.ts";

const usual = Object.entries(report["usual mistakes"]);
const NAMES = ["Same GSTIN and bill number, as a VLOOKUP does", "Same, after cleaning up the numbers", "DataPulse"];
const bills = usual[0]![1].bills;
const own = usual[2]![1];

export function About() {
  return (
    <div className="about">
      <section>
        <h2>It finds the bills that a VLOOKUP misses</h2>
        <p>The portal says <b>INV/2026-27/0042</b> and your books say <b>42</b>. A small trained model weighs the number, the date, the amount, the tax and the GSTIN together, and tells you why it joined two bills. When it is not sure, it asks you.</p>
        <table className="found">
          <caption>Bills found, out of {plural(bills, "bill")} in 100 made-up months</caption>
          <tbody>
            {usual.map(([key, row], i) => (
              <tr key={key} className={i === 2 ? "is-own" : ""}>
                <th scope="row">{NAMES[i]}</th>
                <td><span className="found-bar" style={{ width: `${row["found %"] * 0.72}%` }} /><b>{row["found %"]}%</b></td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="small">It asked about another {own["asked %"]}% and joined the wrong bills in {own["wrong %"]}% of matches. The model learned from made-up bills with typical typing mistakes, and these months were not among them. Real books will differ.</p>
      </section>
      <section>
        <h2>What it does with your files</h2>
        <p>They are read in this browser and are not uploaded. There is no account and no server.</p>
        <p>You can keep unfiled bills for next month, and your answers adjust the model. Both stay on this device until you clear them.</p>
        <p><button type="button" className="quiet" onClick={() => void saveExampleFiles()}>Download two example files</button></p>
      </section>
      <section>
        <h2>What it leaves to you</h2>
        <ul>
          <li>It does not file a return. Check the result with your accountant before you claim.</li>
          <li>Amended bills, imports and credit from a head office are named, but not checked.</li>
          <li>Credit also needs a supplier who paid the tax, and a bill that you pay within 180 days.</li>
        </ul>
        <p className="small">The GST portal explains <a href="https://tutorial.gst.gov.in/userguide/returns/FAQ_gstr2b.htm">what GSTR-2B is and how to download it</a>.</p>
      </section>
    </div>
  );
}

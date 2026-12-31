# DataPulse AI

Tells a business which GST credit it can safely claim this month, and which supplier is holding up the rest.

**Live: https://harsh1prajapati.github.io/datapulse-ai/** (open the made-up month, no files needed)

![The result for a made-up month: the credit to claim now, and lists of bills that need work](screenshot.png)

A business in India gets back the GST it paid on purchases, but only for bills that its suppliers have filed. The government lists those in a file called GSTR-2B. Every month somebody compares that list with the purchase register by hand, and the two never agree: the portal says `INV/2026-27/0042`, the books say `42`, the date is a day off, a digit is swapped.

Give DataPulse both files. It

- pairs the bills with a small trained model, and says why it joined two bills
- shows the tax to claim now, and the tax that is held back with the reason
- asks when it is not sure, and learns from the answers
- finds bills that were entered twice, wrong GSTINs, IGST filed as CGST and SGST, and credit the portal refuses
- writes a message to each supplier with missing bills, in English or Hindi
- keeps unfiled bills for the next month, because suppliers often file late
- saves everything as an Excel file

It reads registers from any billing program as `.xlsx` or `.csv`, and GSTR-2B as Excel or JSON. The columns are found by their names and contents, and can be corrected by hand. The files are read in the browser and are not uploaded.

## How well it matches

Bills found in 100 made-up months that the model never saw:

| Kind of month | Same GSTIN and number (VLOOKUP) | Same, after cleaning the numbers | DataPulse | Asked | Wrong pairs |
| --- | --- | --- | --- | --- | --- |
| Usual typing mistakes | 54.2% | 58.4% | **97.9%** | 0.8% | 0.01% |
| Careless books | 24.1% | 32.1% | **94.2%** | 2.4% | 0.01% |
| Mistakes not in training | 34.7% | 37.5% | **95.3%** | 1.7% | 0.01% |

The model learned from made-up bills, because real ones are private. "Mistakes not in training" adds slips such as `NOV-42` or `42 (INV/42)` that the training data does not have. Real books will differ from all three.

## How it works

1. `src/core/read.ts` and `columns.ts` turn a file into rows and find what each column holds.
2. `bills.ts` adds up bills that take several lines and sets aside lines typed twice.
3. `match.ts` compares likely pairs by 14 signals, such as "both numbers end in 42" or "no other bill of this supplier has this amount". A logistic regression turns them into a chance. Pairs above 90% are joined, pairs from 35% to 90% are asked about, and no bill is used twice.
4. `result.ts` sorts the bills and counts the money. When the two sides differ, only the smaller tax is called safe.

The model is 15 numbers in `src/core/model.json`. An answer moves them a little on that device, never by more than 1 from where training left them.

## Run it

Needs Node.js 24 or newer.

```
npm install
npm run dev
```

`npm test` runs the tests. To train the model again:

```
npm run pairs
pip install -r model/requirements.txt
python model/train.py
npm run evaluate
```

## Limits

- It does not file a return, and it is not tax advice. Check the result with an accountant.
- Amended bills (B2BA), imports and credit from a head office are named, but not checked.
- The layout of the portal's files is built from public descriptions and tested with made-up files. If a column is read wrongly, it can be changed under "How your files were read".
- A bill in GSTR-2B is only one condition for the credit. The supplier must have paid the tax, and the bill must be paid within 180 days.

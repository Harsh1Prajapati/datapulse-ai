import { FIELD_NAMES, FIELDS, missingFields, type Columns, type Field } from "../core/columns.ts";
import { withColumns, type Opened } from "../core/open.ts";
import { toText } from "../core/text.ts";

const SHOWN = FIELDS.filter((field) => !["kind", "available", "reason"].includes(field));

/** Shows which column was taken for what, and lets a person change it. */
export function ColumnCheck({ file, onChange }: { file: Opened; onChange: (file: Opened) => void }) {
  const name = file.side === "books" ? "your purchase register" : "the GSTR-2B file";
  return (
    <div className="columns">
      {file.pages.map(({ sheet, layout }, page) => {
        const missing = missingFields(layout.columns);
        const choose = (field: Field, value: string): void => {
          const columns: Columns = { ...layout.columns };
          if (value === "") delete columns[field];
          else columns[field] = Number(value);
          onChange(withColumns(file, page, columns));
        };
        return (
          <fieldset key={sheet.name}>
            <legend>Columns in {name}{file.pages.length > 1 && `, sheet ${sheet.name}`}</legend>
            {missing.length > 0 && <p className="alert" role="alert">Choose the column for: {missing.map((field) => FIELD_NAMES[field].toLowerCase()).join(", ")}.</p>}
            <div className="column-grid">
              {SHOWN.map((field) => (
                <label key={field} className={missing.includes(field) ? "is-missing-field" : ""}>
                  {FIELD_NAMES[field]}
                  <select value={layout.columns[field] ?? ""} onChange={(event) => choose(field, event.target.value)}>
                    <option value="">Not in the file</option>
                    {layout.titles.map((title, c) => <option key={c} value={c}>{title}: {toText(sheet.rows[layout.first]?.[c]).slice(0, 24) || "empty"}</option>)}
                  </select>
                </label>
              ))}
            </div>
          </fieldset>
        );
      })}
    </div>
  );
}

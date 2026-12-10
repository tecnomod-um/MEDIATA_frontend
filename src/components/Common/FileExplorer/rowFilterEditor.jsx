import React from "react";
import IconButton from "@mui/material/IconButton";
import AddIcon from "@mui/icons-material/Add";
import CloseIcon from "@mui/icons-material/Close";
import Styles from "./fileExplorer.module.css";

export const newRowFilterRule = () => ({ column: "", alternativeColumns: [], type: "DECIMAL", operator: "LT", values: [""], ignoreCase: false, dateFormat: "YYYY-MM-DD" });
export const newRowFilter = () => ({ action: "REMOVE", match: "ALL", invalidPolicy: "FAIL", rules: [newRowFilterRule()] });
const comparison = [["EQ", "Equals"], ["NE", "Does not equal"], ["LT", "Less than"], ["LTE", "At most"], ["GT", "Greater than"], ["GTE", "At least"], ["BETWEEN", "Between (inclusive)"], ["NOT_BETWEEN", "Outside range"]];
const categories = [["EQ", "Equals"], ["NE", "Does not equal"], ["IN", "Is one of"], ["NOT_IN", "Is not one of"]];
const missing = [["IS_MISSING", "Is missing"], ["IS_NOT_MISSING", "Is not missing"]];
const formats = ["YYYY-MM-DD", "DD/MM/YYYY", "MM/DD/YYYY", "YYYY/MM/DD", "DD-MM-YYYY", "MM-DD-YYYY"];

export function rowFilterPayload(filter) {
  return { ...filter, rules: filter.rules.map(rule => ({ ...rule,
    alternativeColumns: [...new Set((rule.alternativeColumns || []).filter(column => column.trim()))],
    values: ["IN", "NOT_IN"].includes(rule.operator) ? rule.values.filter(value => value.trim()) : rule.values,
  })) };
}

export function validateRowFilter(filter) {
  if (!filter?.rules?.length || filter.rules.length > 20) return "Add between 1 and 20 row filter conditions.";
  for (const rule of filter.rules) {
    if (!rule.column.trim()) return "Enter a column for every row filter condition.";
    if ((rule.alternativeColumns || []).length > 20 || (rule.alternativeColumns || []).some(column => column.length > 500))
      return "Use at most 20 alternative column names, up to 500 characters each.";
    if (!missing.some(([operator]) => operator === rule.operator) && (!rule.values.length || rule.values.some(value => !value.trim())))
      return "Enter comparison values for every row filter condition.";
  }
  return null;
}

export default function RowFilterEditor({ value, onChange, disabled }) {
  const update = (key, next) => onChange({ ...value, [key]: next });
  const updateRule = (index, patch) => update("rules", value.rules.map((rule, current) => current === index ? { ...rule, ...patch } : rule));
  return <fieldset className={Styles.rowFilterEditor} disabled={disabled}>
    <div className={Styles.rowFilterSettings}>
      <label>Action<select className={Styles.cleanControl} value={value.action} onChange={event => update("action", event.target.value)}>
        <option value="REMOVE">Remove matching rows</option><option value="KEEP">Keep matching rows</option>
      </select></label>
      <label>Match<select className={Styles.cleanControl} value={value.match} onChange={event => update("match", event.target.value)}>
        <option value="ALL">All conditions</option><option value="ANY">Any condition</option>
      </select></label>
      <label>Missing or invalid values<select className={Styles.cleanControl} value={value.invalidPolicy} onChange={event => update("invalidPolicy", event.target.value)}>
        <option value="FAIL">Stop cleaning</option><option value="KEEP">Keep row</option><option value="REMOVE">Remove row</option>
      </select></label>
    </div>
    {value.rules.map((rule, index) => {
      const noValue = missing.some(([operator]) => operator === rule.operator);
      const range = ["BETWEEN", "NOT_BETWEEN"].includes(rule.operator);
      const set = ["IN", "NOT_IN"].includes(rule.operator);
      const operators = [...(rule.type === "CATEGORY" ? categories : comparison), ...missing];
      const inputType = rule.type === "DATE" ? "date" : "text";
      return <div className={Styles.rowFilterRule} key={index} role="group" aria-label={`Row filter condition ${index + 1}`}>
        <div className={Styles.rowFilterFields}>
          <label>Column<input className={Styles.cleanControl} aria-label={`Column ${index + 1}`} maxLength={500} value={rule.column}
            onChange={event => updateRule(index, { column: event.target.value })} /></label>
          <label>Type<select className={Styles.cleanControl} aria-label={`Type ${index + 1}`} value={rule.type}
            onChange={event => updateRule(index, { type: event.target.value, operator: "EQ", values: [""] })}>
            <option value="DECIMAL">Number</option><option value="INTEGER">Integer only</option><option value="CATEGORY">Category</option><option value="DATE">Date</option>
          </select></label>
          <label>Condition<select className={Styles.cleanControl} aria-label={`Condition ${index + 1}`} value={rule.operator}
            onChange={event => updateRule(index, { operator: event.target.value, values: missing.some(([op]) => op === event.target.value) ? [] :
              ["BETWEEN", "NOT_BETWEEN"].includes(event.target.value) ? [rule.values[0] || "", rule.values[1] || ""] : [rule.values[0] || ""] })}>
            {operators.map(([operator, label]) => <option key={operator} value={operator}>{label}</option>)}
          </select></label>
          <IconButton title="Remove condition" aria-label={`Remove condition ${index + 1}`} disabled={disabled || value.rules.length === 1}
            onClick={() => update("rules", value.rules.filter((_, current) => current !== index))} size="small"><CloseIcon fontSize="small" /></IconButton>
        </div>
        <details className={Styles.rowFilterAliases}>
          <summary>Other column names</summary>
          <label>Names (one per line)<textarea className={`${Styles.cleanControl} ${Styles.rowFilterSet}`}
            aria-label={`Other column names ${index + 1}`} rows={2}
            value={(rule.alternativeColumns || []).join("\n")}
            onChange={event => updateRule(index, { alternativeColumns: event.target.value.split("\n") })} /></label>
        </details>
        {!noValue && <div className={Styles.rowFilterValues}>
          {set ? <label>Values (one per line)<textarea className={`${Styles.cleanControl} ${Styles.rowFilterSet}`} aria-label={`Values ${index + 1}`}
            value={rule.values.join("\n")} onChange={event => updateRule(index, { values: event.target.value.split("\n") })} rows={3} /></label> :
            <label>{range ? "From" : "Value"}<input className={Styles.cleanControl} type={inputType} inputMode={rule.type === "INTEGER" || rule.type === "DECIMAL" ? "decimal" : undefined}
              aria-label={`Value ${index + 1}`} value={rule.values[0] || ""} onChange={event => updateRule(index, { values: [event.target.value, ...rule.values.slice(1)] })} /></label>}
          {range && <label>To<input className={Styles.cleanControl} type={inputType} aria-label={`Upper value ${index + 1}`} value={rule.values[1] || ""}
            onChange={event => updateRule(index, { values: [rule.values[0], event.target.value] })} /></label>}
          {rule.type === "DATE" && <label>Date format in dataset<select className={Styles.cleanControl} aria-label={`Date format ${index + 1}`} value={rule.dateFormat}
            onChange={event => updateRule(index, { dateFormat: event.target.value })}>{formats.map(format => <option key={format}>{format}</option>)}</select></label>}
          {rule.type === "CATEGORY" && <label className={Styles.cleanCheckboxLabel}><input type="checkbox" checked={rule.ignoreCase}
            onChange={event => updateRule(index, { ignoreCase: event.target.checked })} />Ignore case</label>}
        </div>}
      </div>;
    })}
    <button className={Styles.rowFilterAdd} type="button" disabled={disabled || value.rules.length >= 20}
      onClick={() => update("rules", [...value.rules, newRowFilterRule()])}><AddIcon fontSize="small" />Add condition</button>
  </fieldset>;
}

import React, { memo } from "react";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import HighlightOffIcon from "@mui/icons-material/HighlightOff";
import HelpOutlineIcon from "@mui/icons-material/HelpOutline";
import { inspectionReportData } from "./inspectionReportData";
import Styles from "./projectInspection.module.css";

function Availability({ available }) {
  const Icon = available === true ? CheckCircleOutlineIcon : available === false ? HighlightOffIcon : HelpOutlineIcon;
  return <span className={Styles.availability}>
    <Icon fontSize="small" className={available === true ? Styles.available : available === false ? Styles.unavailable : undefined} />
    {available === true ? "Available" : available === false ? "Unavailable" : "Not checked"}
  </span>;
}

function InspectionReport({ report }) {
  const { nodes, failures, capabilities, messages } = inspectionReportData(report);
  return <section aria-label="Inspection results" className={Styles.report}>
    <h4>Node availability</h4>
    {nodes.length ? <table className={Styles.nodeTable}>
      <thead><tr><th scope="col">Node</th><th scope="col">Metadata</th><th scope="col">FDP</th></tr></thead>
      <tbody>{nodes.map((node, index) => <tr key={node.id || index}>
        <th scope="row">{node.name}</th>
        <td><Availability available={node.metadataAvailable} /></td>
        <td><Availability available={node.fdpAvailable} /></td>
      </tr>)}</tbody>
    </table> : <p className={Styles.empty}>No node checks were returned.</p>}
    {failures.length > 0 && <section className={Styles.reportSection} aria-label="Inspection failures">
      <h4>Checks not completed</h4>
      <ul className={Styles.failures}>{failures.map((failure, index) => <li key={index}>
        <strong>{failure.operation}{failure.node ? ` - ${failure.node}` : ""}</strong>
        <span>{failure.message}</span>
      </li>)}</ul>
    </section>}
    {capabilities.length > 0 && <section className={Styles.reportSection} aria-label="Configured capabilities">
      <h4>Configured capabilities</h4>
      <dl className={Styles.capabilities}>{capabilities.map(capability => <div key={capability.label}>
        <dt>{capability.label}</dt><dd>{capability.configured ? "Configured" : "Not configured"}</dd>
      </div>)}</dl>
    </section>}
    {messages.length > 0 && <details className={Styles.trace}>
      <summary>FIPA message trace ({messages.length})</summary>
      <ol>{messages.map((message, index) => <li key={index}>
        <span>{message.operation}</span><code>{message.performative}</code>
      </li>)}</ol>
    </details>}
  </section>;
}

export default memo(InspectionReport);

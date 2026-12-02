import React, { useCallback, useEffect, useRef, useState } from "react";
import IconButton from "@mui/material/IconButton";
import CircularProgress from "@mui/material/CircularProgress";
import CloseIcon from "@mui/icons-material/Close";
import SummarizeIcon from "@mui/icons-material/Summarize";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import StopIcon from "@mui/icons-material/Stop";
import RefreshIcon from "@mui/icons-material/Refresh";
import OverlayWrapper from "../../Common/OverlayWrapper/overlayWrapper";
import { getAgentActions } from "../../../util/agentInspections";
import {
  summaryAvailable, getSummaryDatasets, startDatasetSummary, cancelDatasetSummary,
  pollDatasetSummary, releasedFeatures, featureKind, featureComparisons, summaryTask,
  summaryErrorMessage, summaryText, MAX_VARIABLES,
} from "../../../util/agentSummaries";
import { inspectionProjectName } from "../ProjectInspection/inspectionReportData";
import AgentProgress from '../AgentProgress/agentProgress';
import ModalStyles from "../../Alignment/DescriptionModal/descriptionModal.module.css";
import Styles from "../ProjectInspection/projectInspection.module.css";
import SummaryStyles from "./datasetSummary.module.css";
import { useSafeUiIntent } from '../../../context/safeUiIntentContext';

const labels = { RUNNING: "Running", COMPLETED: "Completed", PARTIAL: "Partially completed", FAILED: "Failed", CANCELLED: "Cancelled" };
const newFilter = () => ({ feature: "", comparison: "EQUAL", values: ["", ""] });
const comparisonLabels = { EQUAL: "Equals", GREATER: "Greater than", LESS: "Less than", BETWEEN: "Between" };
const omissionLabels = { SUPPRESSED: "Withheld by node disclosure controls", NOT_RELEASED: "Not released by the node" };

function SummaryReport({ report, projectId, dataset, onShow }) {
  const navigation = useSafeUiIntent();
  const features = releasedFeatures(report);
  const omissions = Array.isArray(report.omissions) ? report.omissions : [];
  const decisions = Array.isArray(report.decisions) ? report.decisions : [];
  const messages = Array.isArray(report.messages) ? report.messages : [];
  return <section className={Styles.report} aria-label="Dataset summary results">
    <h4>Aggregate statistics</h4>
    {features.length ? <div className={SummaryStyles.tableScroll} tabIndex={0} role="region" aria-label="Feature statistics">
      <table className={SummaryStyles.stats}>
        <thead><tr>{["Feature", "Type", "Count", "Min", "Max", "Mean", "Median"].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
        <tbody>{features.map((feature, index) => <tr key={`${feature.name}-${index}`}>
          <th scope="row">{feature.name}{dataset && navigation && <div>
            {['discovery', 'alignment'].filter(view => navigation.hasLoadedTarget({ type: 'show-feature', view,
              target: { projectId, nodeId: dataset.nodeId, fileName: dataset.fileName, featureName: feature.name } })).map(view => <button key={view} type="button" className={Styles.secondaryButton}
              onClick={() => { if (navigation.requestUiIntent({ type: 'show-feature', view,
                target: { projectId, nodeId: dataset.nodeId, fileName: dataset.fileName, featureName: feature.name } }, { userRequested: true })) onShow(); }}>
              Show in {view === 'discovery' ? 'Discovery' : 'Alignment'}
            </button>)}
          </div>}</th>
          {["type", "count", "min", "max", "mean", "median"].map(key => <td key={key}>{summaryText(feature[key])}</td>)}
        </tr>)}</tbody>
      </table>
    </div> : <p className={Styles.empty}>No feature statistics were released.</p>}
    {omissions.length > 0 && <section className={Styles.reportSection} aria-label="Omissions">
      <h4>Omissions</h4><ul className={Styles.failures}>{omissions.map((item, index) => <li key={index}>
        <strong>{summaryText(item?.name)}</strong><span>{omissionLabels[item?.reason] || summaryText(item?.reason)}</span>
      </li>)}</ul>
    </section>}
    {decisions.length > 0 && <section className={Styles.reportSection} aria-label="Agent decisions">
      <h4>Decisions</h4><ul className={Styles.failures}>{decisions.map((item, index) => <li key={index}>
        <strong>{summaryText(item?.operation)}</strong><span>{summaryText(item?.reason)}</span>
      </li>)}</ul>
    </section>}
    {messages.length > 0 && <details className={Styles.trace}>
      <summary>FIPA message trace ({messages.length})</summary>
      <ol>{messages.map((message, index) => <li key={index}>
        <span>{summaryText(message?.operation)}</span><code>{summaryText(message?.performative)}</code>
      </li>)}</ol>
    </details>}
  </section>;
}

export default function DatasetSummary({ projectId, projectName, onTaskChange, actionCatalogue }) {
  const [available, setAvailable] = useState(false);
  const [open, setOpen] = useState(false);
  const [datasets, setDatasets] = useState([]);
  const [datasetIndex, setDatasetIndex] = useState("");
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState("");
  const [listAttempt, setListAttempt] = useState(0);
  const [run, setRun] = useState(null);
  const [overview, setOverview] = useState(null);
  const [variables, setVariables] = useState([]);
  const [useFilter, setUseFilter] = useState(false);
  const [filter, setFilter] = useState(newFilter);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [pollError, setPollError] = useState("");
  const [pollAttempt, setPollAttempt] = useState(0);
  const [expired, setExpired] = useState(false);
  const mounted = useRef(false), busy = useRef(false), overviewRun = useRef(true);
  const datasetsLoaded = useRef(false);
  const dialog = useRef(null), trigger = useRef(null);
  const close = useCallback(() => setOpen(false), []);
  let storedProject;
  try { storedProject = localStorage.getItem("selectedProject"); } catch { /* Optional display preference. */ }
  const displayName = inspectionProjectName(projectId, projectName, storedProject);
  const dataset = datasets[datasetIndex];
  const features = releasedFeatures(overview);
  const filterFeature = features.find(feature => feature.name === filter.feature);
  const running = run?.state === "RUNNING" && !expired;
  const locked = running || !!pending;
  const task = { projectId, dataset, variables, filters: useFilter ? [{ ...filter, values: filter.values.slice(0, filter.comparison === "BETWEEN" ? 2 : 1) }] : [], features };
  let validation = "";
  try { summaryTask(task); } catch (issue) { validation = issue.message; }
  if (!validation && overview && features.length && variables.length === 0) validation = "Select at least one variable.";

  useEffect(() => {
    mounted.current = true;
    if (actionCatalogue !== undefined) {
      setAvailable(summaryAvailable(actionCatalogue));
      return () => { mounted.current = false; };
    }
    const controller = new AbortController();
    getAgentActions(controller.signal).then(data => {
      if (!controller.signal.aborted) setAvailable(summaryAvailable(data));
    }).catch(() => { /* An unconfirmed catalogue must not expose the action. */ });
    return () => { mounted.current = false; controller.abort(); };
  }, [actionCatalogue]);

  useEffect(() => {
    if (!open || !available || datasetsLoaded.current) return;
    const controller = new AbortController();
    setLoading(true);
    setListError("");
    getSummaryDatasets(projectId, controller.signal).then(data => {
      if (!controller.signal.aborted) { setDatasets(data); datasetsLoaded.current = true; }
    }).catch(issue => {
      if (!controller.signal.aborted) setListError(summaryErrorMessage(issue, "Datasets could not be loaded."));
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [open, available, projectId, listAttempt]);

  const update = useCallback(result => {
    setRun(result);
    if (overviewRun.current && ["COMPLETED", "PARTIAL"].includes(result.state) && result.report) {
      setOverview(result.report);
      setVariables(releasedFeatures(result.report).map(feature => feature.name).slice(0, MAX_VARIABLES));
    }
  }, []);

  useEffect(() => {
    if (!run?.id || run.state !== "RUNNING" || expired || pending) return;
    const controller = new AbortController();
    setPollError("");
    pollDatasetSummary({ id: run.id, signal: controller.signal, onUpdate: update }).catch(issue => {
      if (controller.signal.aborted) return;
      setPollError(summaryErrorMessage(issue, "Status could not be refreshed. The summary may still be running."));
      if (issue?.response?.status === 404) setExpired(true);
    });
    return () => controller.abort();
  }, [run?.id, run?.state, expired, pending, pollAttempt, update]);

  useEffect(() => {
    onTaskChange?.(`summary:${projectId}`, run || pending ? {
      label: 'Summarize dataset', scope: `${displayName}${dataset ? ` / ${dataset.nodeName || dataset.nodeId} / ${dataset.fileName}` : ''}`,
      active: running || !!pending,
      status: expired ? 'Expired or unavailable' : pollError ? 'Status unavailable; reopen to retry' : pending ? 'Request pending' : labels[run?.state],
      progress: run?.progress, state: pollError || expired ? 'UNKNOWN' : run?.state,
    } : null);
  }, [onTaskChange, projectId, displayName, dataset, run?.id, run?.state, run?.progress?.events?.at(-1)?.sequence, running, pending, expired, pollError]);

  useEffect(() => {
    if (!open) return;
    dialog.current?.focus();
    const keydown = event => {
      if (event.key === "Escape") close();
      if (event.key !== "Tab") return;
      const controls = Array.from(dialog.current?.querySelectorAll("button:not(:disabled), select:not(:disabled), input:not(:disabled), summary, [tabindex='0']") || [])
        .filter(control => control.getClientRects().length > 0);
      const first = controls[0], last = controls[controls.length - 1];
      if (!first) return;
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog.current)) {
        event.preventDefault(); first.focus();
      }
    };
    window.addEventListener("keydown", keydown);
    const returnFocus = trigger.current;
    return () => { window.removeEventListener("keydown", keydown); returnFocus?.focus(); };
  }, [open, close]);

  const execute = async kind => {
    if (busy.current) return;
    busy.current = true;
    setPending(kind);
    setError("");
    try {
      if (kind !== "cancel") overviewRun.current = kind === "overview";
      const result = kind === "cancel" ? await cancelDatasetSummary(run.id)
        : await startDatasetSummary(kind === "overview" ? { projectId, dataset } : task);
      if (mounted.current) { update(result); setExpired(false); setPollError(""); }
    } catch (issue) {
      if (mounted.current) {
        setError(summaryErrorMessage(issue, kind === "cancel"
          ? "Cancellation could not be confirmed. Refresh the status before trying again."
          : "The summary could not be started. Please try again."));
        if (kind === "cancel" && issue?.response?.status === 404) setExpired(true);
      }
    } finally { busy.current = false; if (mounted.current) setPending(""); }
  };

  if ((!available && !run) || projectId == null || String(projectId).trim() === "") return null;
  return <>
    <button ref={trigger} type="button" className={Styles.secondaryButton} onClick={() => setOpen(true)}>
      <SummarizeIcon fontSize="small" /> Summarize dataset
      {running && <span className={Styles.runningDot} aria-label="Last known status: running" />}
    </button>
    {open && <OverlayWrapper isOpen={open} closeModal={close} modalClassName={ModalStyles.overlayModal}>
      <div ref={dialog} tabIndex={-1} className={Styles.modal} role="dialog" aria-modal="true" aria-labelledby="dataset-summary-title">
        <header className={ModalStyles.modalHeader}>
          <h3 id="dataset-summary-title" className={ModalStyles.title}><SummarizeIcon fontSize="small" /> Summarize dataset</h3>
          <IconButton className={ModalStyles.iconBtn} onClick={close} aria-label="Close summary" title="Close summary" size="small"><CloseIcon fontSize="small" /></IconButton>
        </header>
        <section className={`${ModalStyles.modalContent} ${Styles.content}`}>
          <div className={Styles.scope}><strong>{displayName}</strong><span>Aggregate computation only. Source datasets will not be modified.</span></div>
          {!available && <p>Dataset summaries are unavailable.</p>}
          {loading && <div role="status">Loading datasets...</div>}
          {listError && <div className={Styles.error} role="alert">{listError}</div>}
          {!loading && !listError && datasets.length === 0 && <p>No datasets are available for this project.</p>}
          <label className={SummaryStyles.field}>Dataset
            <select value={datasetIndex} disabled={locked || loading || !!listError} onChange={event => {
              setDatasetIndex(event.target.value); setRun(null); setOverview(null); setVariables([]);
              setUseFilter(false); setFilter(newFilter()); setError(""); setPollError(""); setExpired(false);
            }}>
              <option value="">Select dataset</option>
              {datasets.map((item, index) => <option key={`${item.nodeId}-${item.fileName}`} value={String(index)}>
                {item.nodeName || item.nodeId} / {item.fileName}{Number.isFinite(item.sizeBytes) ? ` (${item.sizeBytes.toLocaleString()} bytes)` : ""}
              </option>)}
            </select>
          </label>
          {run && <>
            <div className={Styles.status} role="status" aria-live="polite">
              {running && !pollError && <CircularProgress size={18} color="inherit" aria-label="Summary running" />}
              <strong>{expired ? "Expired or unavailable" : pollError ? "Status unavailable" : labels[run.state]}</strong>
              {pending === "cancel" && <span>Requesting cancellation...</span>}
            </div>
            <div className={Styles.timestamps}>{[["Started", run.startedAt], ["Finished", run.finishedAt]].filter(([, value]) => value).map(([label, value]) =>
              <span key={label}>{label}: <time dateTime={value}>{Number.isNaN(new Date(value).getTime()) ? value : new Date(value).toLocaleString()}</time></span>
            )}</div>
            <AgentProgress progress={run.progress} state={pollError || expired ? 'UNKNOWN' : run.state} />
            {run.state === "PARTIAL" && <p>Some statistics could not be released. Review omissions and decisions.</p>}
            {run.state === "FAILED" && <p>The summary failed.</p>}
            {run.state === "CANCELLED" && <p>The summary was cancelled.</p>}
            {run.error && <div className={Styles.error} role="alert">{summaryText(typeof run.error === "object" ? run.error.message : run.error)}</div>}
            {run.report && <SummaryReport report={run.report} projectId={projectId} dataset={dataset} onShow={close} />}
            {run.state === "COMPLETED" && !run.report && <p>No report was returned.</p>}
          </>}
          {overview && features.length > 0 && <fieldset className={SummaryStyles.refine} disabled={locked}>
            <legend>Refine summary</legend>
            <details className={Styles.trace}>
              <summary>Variables ({variables.length}/{MAX_VARIABLES})</summary>
              <div className={SummaryStyles.variables}>{features.map(feature => <label key={feature.name}>
                <input type="checkbox" checked={variables.includes(feature.name)} disabled={!variables.includes(feature.name) && variables.length >= MAX_VARIABLES}
                  onChange={event => setVariables(current => event.target.checked ? [...current, feature.name] : current.filter(name => name !== feature.name))} />
                {feature.name}
              </label>)}</div>
            </details>
            <label className={SummaryStyles.checkbox}><input type="checkbox" checked={useFilter} onChange={event => setUseFilter(event.target.checked)} />Apply a filter</label>
            {useFilter && <div className={SummaryStyles.filter}>
              <label className={SummaryStyles.field}>Feature<select value={filter.feature} onChange={event => setFilter({ ...newFilter(), feature: event.target.value })}>
                <option value="">Select feature</option>
                {features.filter(feature => featureComparisons(feature).length).map(feature => <option key={feature.name} value={feature.name}>{feature.name}</option>)}
              </select></label>
              <label className={SummaryStyles.field}>Comparison<select value={filter.comparison} disabled={!filterFeature} onChange={event => setFilter(current => ({ ...current, comparison: event.target.value, values: ["", ""] }))}>
                {(filterFeature ? featureComparisons(filterFeature) : ["EQUAL"]).map(comparison => <option key={comparison} value={comparison}>{comparisonLabels[comparison]}</option>)}
              </select></label>
              {Array.from({ length: filter.comparison === "BETWEEN" ? 2 : 1 }, (_, index) => <label key={index} className={SummaryStyles.field}>
                {filter.comparison === "BETWEEN" ? index === 0 ? "Lower bound" : "Upper bound" : "Value"}
                <input type={featureKind(filterFeature?.type) === "number" ? "number" : featureKind(filterFeature?.type) === "date" ? "date" : "text"}
                  step={featureKind(filterFeature?.type) === "number" ? "any" : undefined} disabled={!filterFeature} value={filter.values[index]}
                  onChange={event => { const values = [...filter.values]; values[index] = event.target.value; setFilter(current => ({ ...current, values })); }} />
              </label>)}
            </div>}
            {validation && <p className={SummaryStyles.validation}>{validation}</p>}
          </fieldset>}
          {(error || pollError) && <div role="alert" className={Styles.error}>{error || pollError}</div>}
        </section>
        <footer className={Styles.footer}>
          {(listError || (pollError && !expired)) && <button className={Styles.secondaryButton} type="button" disabled={!!pending || loading} onClick={() => {
            if (listError) setListAttempt(value => value + 1);
            if (pollError) setPollAttempt(value => value + 1);
          }}><RefreshIcon fontSize="small" /> Retry</button>}
          {running ? <button className={Styles.secondaryButton} type="button" disabled={!!pending} onClick={() => execute("cancel")}><StopIcon fontSize="small" /> Cancel summary</button>
            : <>
              <button className={overview ? Styles.secondaryButton : Styles.primaryButton} type="button" disabled={!available || !dataset || !!pending || loading || !!listError} onClick={() => execute("overview")}>
                {pending === "overview" ? <CircularProgress size={16} color="inherit" /> : <PlayArrowIcon fontSize="small" />}
                {overview ? "Run overview again" : "Start aggregate overview"}
              </button>
              {overview && features.length > 0 && <button className={Styles.primaryButton} type="button" disabled={!available || !!validation || !!pending || loading || !!listError} onClick={() => execute("refine")}>
                {pending === "refine" ? <CircularProgress size={16} color="inherit" /> : <PlayArrowIcon fontSize="small" />} Start aggregate refinement
              </button>}
            </>}
        </footer>
      </div>
    </OverlayWrapper>}
  </>;
}

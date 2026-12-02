import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import IconButton from "@mui/material/IconButton";
import CircularProgress from "@mui/material/CircularProgress";
import CloseIcon from "@mui/icons-material/Close";
import SearchIcon from "@mui/icons-material/Search";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import StopIcon from "@mui/icons-material/Stop";
import RefreshIcon from "@mui/icons-material/Refresh";
import OverlayWrapper from "../../Common/OverlayWrapper/overlayWrapper";
import {
  getAgentActions, startProjectInspection, cancelProjectInspection, pollProjectInspection, inspectionErrorMessage,
} from "../../../util/agentInspections";
import ModalStyles from "../../Alignment/DescriptionModal/descriptionModal.module.css";
import Styles from "./projectInspection.module.css";
import InspectionReport from "./inspectionReport";
import AgentProgress from '../AgentProgress/agentProgress';
import { inspectionFailureMessage, inspectionProjectName } from "./inspectionReportData";

const stateLabels = {
  RUNNING: "Running", COMPLETED: "Completed", PARTIAL: "Partially completed",
  FAILED: "Failed", CANCELLED: "Cancelled",
};

function Timestamp({ label, value }) {
  if (!value) return null;
  const date = new Date(value);
  return <span>{label}: <time dateTime={value}>{Number.isNaN(date.getTime()) ? value : date.toLocaleString()}</time></span>;
}

export default function ProjectInspection({ projectId, projectName, onTaskChange, actionCatalogue }) {
  const [open, setOpen] = useState(false);
  const [actions, setActions] = useState(null);
  const [actionsError, setActionsError] = useState("");
  const [actionsLoading, setActionsLoading] = useState(true);
  const [actionsAttempt, setActionsAttempt] = useState(0);
  const [inspection, setInspection] = useState(null);
  const [pending, setPending] = useState("");
  const [requestError, setRequestError] = useState("");
  const [pollError, setPollError] = useState("");
  const [pollAttempt, setPollAttempt] = useState(0);
  const [expired, setExpired] = useState(false);
  const mounted = useRef(false);
  const busy = useRef(false);
  const dialog = useRef(null);
  const trigger = useRef(null);
  const displayName = useMemo(() => {
    let storedProject;
    try { storedProject = localStorage.getItem("selectedProject"); } catch { /* Storage can be unavailable. */ }
    return inspectionProjectName(projectId, projectName, storedProject);
  }, [projectId, projectName]);
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (actionCatalogue !== undefined) {
      setActions(actionCatalogue); setActionsLoading(false); setActionsError(''); return;
    }
    const controller = new AbortController();
    setActionsLoading(true);
    setActionsError("");
    getAgentActions(controller.signal).then(data => {
      if (!controller.signal.aborted) setActions(data);
    }).catch(() => {
      if (!controller.signal.aborted) setActionsError("Project inspection availability could not be loaded.");
    }).finally(() => {
      if (!controller.signal.aborted) setActionsLoading(false);
    });
    return () => controller.abort();
  }, [actionsAttempt, actionCatalogue]);

  const id = inspection?.id;
  const state = inspection?.state;
  useEffect(() => {
    if (!id || state !== "RUNNING" || expired || pending === "cancel") return;
    const controller = new AbortController();
    setPollError("");
    pollProjectInspection({ id, signal: controller.signal, onUpdate: setInspection }).catch(error => {
      if (controller.signal.aborted) return;
      setPollError(inspectionErrorMessage(error, "Status could not be refreshed. The inspection may still be running."));
      if (error?.response?.status === 404) setExpired(true);
    });
    return () => controller.abort();
  }, [id, state, expired, pending, pollAttempt]);

  useEffect(() => {
    onTaskChange?.(`inspection:${projectId}`, inspection || pending ? {
      label: 'Inspect project', scope: displayName, active: !!pending || (state === 'RUNNING' && !expired),
      status: expired ? 'Expired or unavailable' : pollError ? 'Status unavailable; reopen to retry' : pending ? 'Request pending' : stateLabels[state],
      progress: inspection?.progress, state: pollError || expired ? 'UNKNOWN' : state,
    } : null);
  }, [onTaskChange, projectId, displayName, id, inspection?.progress?.events?.at(-1)?.sequence, pending, state, expired, pollError]);

  useEffect(() => {
    if (!open) return;
    dialog.current?.focus();
    const keydown = event => {
      if (event.key === "Escape") close();
      if (event.key !== "Tab") return;
      const buttons = dialog.current?.querySelectorAll("button:not(:disabled), summary");
      if (!buttons?.length) return;
      const first = buttons[0], last = buttons[buttons.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog.current)) {
        event.preventDefault(); first.focus();
      }
    };
    window.addEventListener("keydown", keydown);
    const returnFocus = trigger.current;
    return () => {
      window.removeEventListener("keydown", keydown);
      returnFocus?.focus();
    };
  }, [open, close]);

  const execute = async (kind) => {
    if (busy.current) return;
    busy.current = true;
    setPending(kind);
    setRequestError("");
    try {
      const result = kind === "cancel"
        ? await cancelProjectInspection(id)
        : await startProjectInspection(projectId);
      if (mounted.current) {
        setInspection(result);
        setExpired(false);
        setPollError("");
      }
    } catch (error) {
      if (mounted.current) {
        setRequestError(inspectionErrorMessage(error, kind === "cancel"
        ? "Cancellation could not be confirmed. Refresh the status before trying again."
        : "The inspection could not be started. Please try again."));
        if (kind === "cancel" && error?.response?.status === 404) setExpired(true);
      }
    } finally {
      busy.current = false;
      if (mounted.current) setPending("");
    }
  };

  const available = actions?.enabled && actions.actions.some(action => action.id === "inspect-project");
  if (projectId == null || String(projectId).trim() === "") return null;
  if (!available && !actionsError && !open && !inspection) return null;

  return <>
    <button ref={trigger} type="button" className={Styles.projectButton} onClick={() => setOpen(true)}>
      <SearchIcon fontSize="small" /> Inspect project
      {state === "RUNNING" && !expired && <span className={Styles.runningDot} aria-label="Last known status: running" />}
    </button>
    {open && <OverlayWrapper isOpen={open} closeModal={close} modalClassName={ModalStyles.overlayModal}>
      <div ref={dialog} tabIndex={-1} className={Styles.modal} role="dialog" aria-modal="true" aria-labelledby="project-inspection-title">
        <header className={ModalStyles.modalHeader}>
          <h3 id="project-inspection-title" className={ModalStyles.title}><SearchIcon fontSize="small" /> Inspect project</h3>
          <IconButton className={ModalStyles.iconBtn} onClick={close} aria-label="Close inspection" title="Close inspection" size="small">
            <CloseIcon fontSize="small" />
          </IconButton>
        </header>
        <section className={`${ModalStyles.modalContent} ${Styles.content}`}>
          <div className={Styles.scope}><strong>{displayName}</strong><span>Read-only | Up to 3 nodes</span></div>
          {actionsError && <div role="alert" className={Styles.error}>{actionsError}</div>}
          {actionsLoading && <div role="status">Checking availability...</div>}
          {!actionsLoading && actions && !available && <p>Project inspection is unavailable.</p>}
          {inspection && <>
            <div className={Styles.status} role="status" aria-live="polite">
              {state === "RUNNING" && !pollError && !expired && <CircularProgress size={18} color="inherit" aria-label="Inspection running" />}
              <strong>{expired ? "Expired or unavailable" : pollError ? "Status unavailable" : stateLabels[state]}</strong>
              {pending === "cancel" && <span>Requesting cancellation...</span>}
            </div>
            <AgentProgress progress={inspection.progress} state={pollError || expired ? 'UNKNOWN' : state} />
            <div className={Styles.timestamps}>
              <Timestamp label="Started" value={inspection.startedAt} />
              <Timestamp label="Finished" value={inspection.finishedAt} />
            </div>
            {state === "PARTIAL" && <p>Some checks could not be completed.</p>}
            {state === "FAILED" && <p>The inspection failed.</p>}
            {state === "CANCELLED" && <p>The inspection was cancelled.</p>}
            {inspection.error && <div role="alert" className={Styles.error}>{inspectionFailureMessage(inspection.error)}</div>}
            {inspection.report != null && <InspectionReport report={inspection.report} />}
            {state === "COMPLETED" && inspection.report == null && <p>No report was returned.</p>}
          </>}
          {(requestError || pollError) && <div role="alert" className={Styles.error}>{requestError || pollError}</div>}
        </section>
        <footer className={Styles.footer}>
          {(actionsError || (pollError && !expired)) && <button type="button" className={Styles.secondaryButton} disabled={actionsLoading || !!pending} onClick={() => {
            if (actionsError) setActionsAttempt(value => value + 1);
            if (pollError) setPollAttempt(value => value + 1);
          }}><RefreshIcon fontSize="small" /> Retry</button>}
          {state === "RUNNING" && !expired
            ? <button type="button" className={Styles.secondaryButton} disabled={!!pending} onClick={() => execute("cancel")}><StopIcon fontSize="small" /> Cancel inspection</button>
            : <button type="button" className={Styles.primaryButton} disabled={!available || !!pending || actionsLoading} onClick={() => execute("start")}>
              {pending === "start" ? <CircularProgress size={16} color="inherit" /> : <PlayArrowIcon fontSize="small" />}
              {pending === "start" ? "Starting..." : inspection ? "Inspect again" : "Start inspection"}
            </button>}
        </footer>
      </div>
    </OverlayWrapper>}
  </>;
}

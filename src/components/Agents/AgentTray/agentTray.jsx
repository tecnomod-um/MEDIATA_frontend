import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import CloseIcon from '@mui/icons-material/Close';
import SmartToyOutlinedIcon from '@mui/icons-material/SmartToyOutlined';
import RefreshIcon from '@mui/icons-material/Refresh';
import LinearProgress from '@mui/material/LinearProgress';
import ProjectInspection from '../ProjectInspection/projectInspection';
import DatasetSummary from '../DatasetSummary/datasetSummary';
import AgentTasks from '../AgentTasks/agentTasks';
import PlatformHelp from '../PlatformHelp/platformHelp';
import AgentProgress from '../AgentProgress/agentProgress';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import { useAgentAlignment, useAgentAlignmentActivity } from '../../../context/agentAlignmentContext';
import { cancelTask } from '../../../util/agentTasks';
import { checkAlignmentProcessing } from '../../../util/agentAlignment';
import { useAgentProject } from '../../../context/agentProjectContext';
import { useSafeUiIntent } from '../../../context/safeUiIntentContext';
import { useAgentDockPosition } from '../../../context/agentDockContext';
import { getProjectList } from '../../../util/petitionHandler';
import { getAgentActions } from '../../../util/agentInspections';
import Styles from './agentTray.module.css';

const InspectionAction = React.memo(ProjectInspection);
const SummaryAction = React.memo(DatasetSummary);
const TaskAction = React.memo(AgentTasks);
const HelpAction = React.memo(PlatformHelp);

function AgentTray() {
  const alignment = useAgentAlignment();
  const alignmentFeedback = useAgentAlignmentActivity();
  const [alignmentError, setAlignmentError] = useState('');
  const [alignmentRefreshing, setAlignmentRefreshing] = useState('');
  const dockPosition = useAgentDockPosition();
  const { project, selectProject } = useAgentProject();
  const { offeredIntent, requestUiIntent, status } = useSafeUiIntent();
  const [open, setOpen] = useState(false);
  const [projects, setProjects] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [catalogue, setCatalogue] = useState(null);
  const [catalogueLoading, setCatalogueLoading] = useState(false);
  const [catalogueError, setCatalogueError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [scopes, setScopes] = useState([]);
  const [tasks, setTasks] = useState({});
  const trigger = useRef(null), closeButton = useRef(null);
  useEffect(() => { if (alignmentFeedback?.viewRequest) setOpen(false); }, [alignmentFeedback?.viewRequest]);
  const reportTask = useCallback((key, task) => setTasks(current => {
    const previous = current[key];
    if (previous === task || (!previous && !task)
      || (previous && task && Object.keys(task).every(field => previous[field] === task[field]))) return current;
    return { ...current, [key]: task };
  }), []);
  useEffect(() => {
    if (open && project) setScopes(current => {
      const existing = current.find(item => item.id === project.id);
      if (existing?.name === project.name) return current;
      return existing ? current.map(item => item.id === project.id ? project : item) : [...current, project];
    });
  }, [open, project?.id, project?.name]);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    const controller = new AbortController();
    setLoading(true); setError('');
    setCatalogueLoading(true); setCatalogueError('');
    getProjectList().then(data => { if (alive) setProjects(Array.isArray(data) ? data : []); })
      .catch(() => { if (alive) setError('Projects could not be loaded.'); })
      .finally(() => { if (alive) setLoading(false); });
    getAgentActions(controller.signal).then(data => { if (alive) setCatalogue(data); })
      .catch(() => { if (alive) { setCatalogue(null); setCatalogueError('Agent availability could not be loaded.'); } })
      .finally(() => { if (alive) setCatalogueLoading(false); });
    return () => { alive = false; controller.abort(); };
  }, [open, attempt]);
  useEffect(() => { if (open) closeButton.current?.focus(); }, [open]);
  const close = () => { setOpen(false); trigger.current?.focus(); };
  const alignmentRuns = Object.values(alignmentFeedback?.activity || {});
  const active = Object.values(tasks).filter(task => task?.active).length
    + alignmentRuns.filter(plan => plan.state === 'RUNNING' || (plan.state === 'SUBMITTED' && !['DONE','FAILED','ERROR','CANCELLED','UNKNOWN'].includes(plan.nodeState))).length;
  return createPortal(<div className={Styles.root} style={dockPosition || undefined}>
    <aside id="agent-drawer" className={`${Styles.drawer} ${open ? Styles.drawerOpen : ''}`} aria-hidden={!open} inert={open ? undefined : ''} aria-labelledby="agent-drawer-title"
      onKeyDown={event => {
        if (event.key === 'Escape' && !document.querySelector('[aria-modal="true"]')) { event.stopPropagation(); close(); }
      }}>
      <header className={Styles.header}><h2 id="agent-drawer-title">Agent</h2>
        <button ref={closeButton} type="button" onClick={close} aria-label="Close Agent panel" title="Close Agent panel"><CloseIcon fontSize="small" /></button>
      </header>
      <div className={Styles.loadRail}>{(loading || catalogueLoading) && <LinearProgress aria-label="Loading agent availability" />}</div>
      <div className={Styles.content}>
        <HelpAction />
        <label className={Styles.field}>Project
          <select aria-label="Agent project" value={project?.id || ''} disabled={loading} onChange={event => {
            const next = projects.find(item => String(item.id) === event.target.value);
            if (next) selectProject({ id: String(next.id), name: next.name });
          }}>
            <option value="">Select a project</option>
            {project && !projects.some(item => String(item.id) === project.id) && <option value={project.id}>{project.name}</option>}
            {projects.map(item => <option key={item.id} value={String(item.id)}>{item.name || `Project ${item.id}`}</option>)}
          </select>
        </label>
        <div className={Styles.loadStatus} role="status">{loading ? 'Loading projects...' : catalogueLoading ? 'Checking agent availability...' : ''}</div>
        {error && <div role="alert">{error} <button type="button" onClick={() => setAttempt(value => value + 1)} title="Retry loading projects" aria-label="Retry loading projects"><RefreshIcon fontSize="small" /></button></div>}
        {!project && <p>Select a project to view available actions.</p>}
        {catalogueError && <div role="alert">{catalogueError} <button type="button" onClick={() => setAttempt(value => value + 1)} title="Retry agent availability" aria-label="Retry agent availability"><RefreshIcon fontSize="small" /></button></div>}
        {!catalogueLoading && !catalogueError && catalogue && (!catalogue.enabled || !catalogue.actions.some(action => ['inspect-project', 'summarize-dataset'].includes(action.id))) && <p>Agent actions are unavailable.</p>}
        <div className={Styles.actionRegion}>{scopes.map(scope => <div key={scope.id} hidden={scope.id !== project?.id} className={Styles.actions}>
          <InspectionAction projectId={scope.id} projectName={scope.name} onTaskChange={reportTask} actionCatalogue={catalogue} />
          <SummaryAction projectId={scope.id} projectName={scope.name} onTaskChange={reportTask} actionCatalogue={catalogue} />
          <TaskAction projectId={scope.id} projectName={scope.name} onTaskChange={reportTask} enabled={catalogue?.enabled === true} />
          {catalogue?.enabled && alignment?.workspaceProject === scope.id && <button type="button" onClick={() => {
            try { alignment.process(scope.id); setAlignmentError(''); } catch (issue) { setAlignmentError(issue.message); }
          }}><PlayArrowIcon fontSize="small" />Review datasets and run</button>}
        </div>)}</div>
        {alignmentError && <p role="alert">{alignmentError}</p>}
        {alignmentFeedback?.status && <p className={Styles.status} role="status">{alignmentFeedback.status}</p>}
        <section className={Styles.tasks} aria-label="Agent task activity">
          <h3>Tasks {active > 0 && `(${active} active)`}</h3>
          {!Object.values(tasks).some(Boolean) && !alignmentRuns.length && <p>No tasks started.</p>}
          {alignmentRuns.map(plan => <div key={plan.id}>
            <strong>Process reviewed alignment</strong>
            {plan.nodeName && <span>{plan.nodeName}</span>}
            <p>{plan.nodeState === 'DONE' ? 'Node processing completed' : plan.nodeState === 'UNKNOWN' || plan.state === 'UNKNOWN' ? 'Status unavailable; verify before retrying' : plan.nodeState ? `Node processing: ${plan.nodeState.toLowerCase()}` : plan.state === 'SUBMITTED' ? 'Processing at node' : plan.state === 'AWAITING_CONFIRMATION' ? 'Preparing approved processing' : plan.state.toLowerCase()}</p>
            <div className={Styles.loadRail}>{['RUNNING','QUEUED','PENDING'].includes(plan.nodeState) && <LinearProgress variant="determinate" value={Math.max(0, Math.min(100, Number(plan.nodePercent) || 0))} aria-label="Node processing progress" />}</div>
            <AgentProgress progress={plan.progress} state={plan.nodeState === 'DONE' ? 'COMPLETED' : plan.state} compact />
            {['UNKNOWN','RUNNING','SUBMITTED'].includes(plan.state) && <button type="button" disabled={!!alignmentRefreshing} onClick={async () => {
              setAlignmentRefreshing(plan.id);
              try { alignment.report(await checkAlignmentProcessing(plan)); setAlignmentError(''); } catch { setAlignmentError('Status could not be refreshed. Do not resubmit until the outcome is confirmed.'); }
              finally { setAlignmentRefreshing(''); }
            }}>Refresh processing status</button>}
            {plan.needsReview && plan.state === 'AWAITING_CONFIRMATION' && <button type="button" disabled={!!alignmentRefreshing} onClick={async () => {
              setAlignmentRefreshing(plan.id);
              try { alignment.report(await cancelTask(plan.id)); setAlignmentError(''); } catch { setAlignmentError('The pending plan could not be discarded. Refresh its status.'); }
              finally { setAlignmentRefreshing(''); }
            }}>Discard pending processing plan</button>}
          </div>)}
          <ul>{Object.entries(tasks).filter(([, task]) => task).map(([key, task]) => <li key={key}>
            <strong>{task.label}</strong><span>{task.scope}</span><span>{task.status}</span>
            {task.progress && <AgentProgress progress={task.progress} state={task.state} compact />}
          </li>)}</ul>
        </section>
        {offeredIntent && <section className={Styles.tasks} aria-label="Feature navigation">
          <p>{offeredIntent.target.fileName} / {offeredIntent.target.featureName}</p>
          <button type="button" onClick={() => {
            requestUiIntent(offeredIntent, { userRequested: true });
          }}>Show in {offeredIntent.view === 'discovery' ? 'Discovery' : 'Alignment'}</button>
        </section>}
        {status && <p className={Styles.status} role="status" aria-live="polite">{status}</p>}
      </div>
    </aside>
    <button ref={trigger} className={Styles.tab} type="button" aria-label="Agent" aria-expanded={open} aria-controls="agent-drawer"
      onClick={() => open ? close() : setOpen(true)} title="Agent tasks">
      <SmartToyOutlinedIcon fontSize="small" />{active > 0 && <span className={Styles.dot} aria-label={`${active} active tasks`} />}
    </button>
  </div>, document.body);
}

export default React.memo(AgentTray);

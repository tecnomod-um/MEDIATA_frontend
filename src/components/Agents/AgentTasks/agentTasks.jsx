import React, { useCallback, useEffect, useRef, useState } from 'react';
import IconButton from '@mui/material/IconButton';
import CircularProgress from '@mui/material/CircularProgress';
import LinearProgress from '@mui/material/LinearProgress';
import CloseIcon from '@mui/icons-material/Close';
import AccountTreeOutlinedIcon from '@mui/icons-material/AccountTreeOutlined';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import RefreshIcon from '@mui/icons-material/Refresh';
import DownloadIcon from '@mui/icons-material/Download';
import OverlayWrapper from '../../Common/OverlayWrapper/overlayWrapper';
import ModalStyles from '../../Alignment/DescriptionModal/descriptionModal.module.css';
import Shared from '../ProjectInspection/projectInspection.module.css';
import Fields from '../DatasetSummary/datasetSummary.module.css';
import Styles from './agentTasks.module.css';
import AgentProgress from '../AgentProgress/agentProgress';
import AlignmentDraftReview from '../AlignmentDraftReview/alignmentDraftReview';
import { useAgentAlignment } from '../../../context/agentAlignmentContext';
import { taskDefinitions, toolLabel, effectLabel, taskFollowUp, buildTaskPlan, getTaskCapabilities, getTaskNodes, getTaskFiles,
  proposeTask, runTask, getTask, cancelTask, taskError } from '../../../util/agentTasks';

const labels = { AWAITING_CONFIRMATION: 'Awaiting confirmation', RUNNING: 'Running', SUBMITTED: 'Job submitted', COMPLETED: 'Completed', FAILED: 'Failed', CANCELLED: 'Cancelled' };
const modalTransition = { enter: 150, exit: 100 };
const cleaningLabels = { removeDuplicates: 'Remove duplicate rows', removeEmptyRows: 'Remove empty rows', trimWhitespace: 'Trim whitespace', removeExtraSpaces: 'Remove extra spaces' };
function ResultValue({ value, depth = 0, technical = false }) {
  if (value == null) return <span>None</span>;
  if (typeof value !== 'object') return <span>{String(value)}</span>;
  if (depth >= 3) return <details><summary>Details</summary><pre>{JSON.stringify(value, null, 2)}</pre></details>;
  if (Array.isArray(value)) return value.length ? <><ul>{value.slice(0, 30).map((item, index) => <li key={index}><ResultValue value={item} depth={depth + 1} technical={technical} /></li>)}</ul>{value.length > 30 && <p>{value.length - 30} more entries in the downloaded result.</p>}</> : <span>No entries</span>;
  return <dl>{Object.entries(value).filter(([key]) => technical || !['jobId', 'iri', 'createdAtMs', 'lastModifiedAtMs', '@context'].includes(key)).slice(0, 30).map(([key, item]) => <div key={key}><dt>{key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ')}</dt><dd><ResultValue value={item} depth={depth + 1} technical={technical} /></dd></div>)}</dl>;
}
function TaskResult({ step, technical, plan, baseline, onShow }) {
  if (['mappings.suggest', 'mappings.draft_from_datasets'].includes(step.tool))
    return <AlignmentDraftReview key={`${plan.id}:${step.index}`} plan={plan} step={step} baseline={baseline} onShow={onShow} />;
  if (!technical && step.tool === 'provenance.export') {
    const graph = step.result?.document?.['@graph'];
    return <p>{Array.isArray(graph) ? `${graph.length} lineage entries returned.` : 'Project provenance returned.'} The full document is available in the download.</p>;
  }
  if (!technical && step.tool === 'nodes.fdp_metadata') return <p>Node FDP metadata returned. The full document is available in the download.</p>;
  if (!technical && step.tool === 'mappings.draft_from_datasets' && Array.isArray(step.result?.hierarchy)) {
    const names = step.result.hierarchy.flatMap(group => Object.keys(group || {}));
    return <><p>{names.length} draft mappings returned. Nothing has been applied.</p><ul>{names.slice(0, 30).map((name, index) => <li key={index}>{name}</li>)}</ul></>;
  }
  return <ResultValue value={step.result} technical={technical} />;
}

export default function AgentTasks({ projectId, projectName, onTaskChange, enabled }) {
  const alignment = useAgentAlignment();
  const draftBaseline = useRef(null);
  const [open, setOpen] = useState(false), [action, setAction] = useState('files');
  const [capabilities, setCapabilities] = useState(null), [nodes, setNodes] = useState([]), [files, setFiles] = useState([]);
  const [nodeId, setNodeId] = useState(''), [fileName, setFileName] = useState(''), [query, setQuery] = useState('');
  const [document, setDocument] = useState(null), [documentName, setDocumentName] = useState('');
  const [cleaning, setCleaning] = useState({ trimWhitespace: true });
  const [jobId, setJobId] = useState(''), [jobKind, setJobKind] = useState('HARMONIZATION');
  const [globalScope, setGlobalScope] = useState(false);
  const [technical, setTechnical] = useState(false);
  const [plan, setPlan] = useState(null), [error, setError] = useState(''), [pending, setPending] = useState('');
  const [statusUnavailable, setStatusUnavailable] = useState(false), [pollAttempt, setPollAttempt] = useState(0);
  const [loading, setLoading] = useState(false), [filesLoading, setFilesLoading] = useState(false), [attempt, setAttempt] = useState(0);
  const trigger = useRef(null), dialog = useRef(null), busy = useRef(false), mounted = useRef(true), uploadVersion = useRef(0);
  const definition = taskDefinitions.find(task => task.id === action);
  const visibleTasks = taskDefinitions.filter(task => technical || !task.advanced || task.id === action);
  const followUp = taskFollowUp(plan);
  const descriptors = capabilities?.specialists.flatMap(specialist => specialist.tools.map(tool => ({ ...tool, specialist: specialist.role }))) || [];
  const descriptor = descriptors.find(tool => tool.name === definition.tool);
  const taskAvailable = definition.id === 'custom' ? capabilities?.enabled === true : descriptor?.enabled === true;
  const planAvailable = plan?.steps.every(step => descriptors.some(tool => tool.name === step.tool && tool.contractVersion === step.version && tool.enabled));
  const running = plan?.state === 'RUNNING';
  const completedDrafts = plan?.state === 'COMPLETED' ? (plan.report?.steps || []).filter(step =>
    !step.error && ['mappings.suggest', 'mappings.draft_from_datasets'].includes(step.tool)) : [];
  const reviewingAlignment = completedDrafts.length > 0;
  const progressSequence = plan?.progress?.events?.[plan.progress.events.length - 1]?.sequence ?? -1;
  const close = useCallback(() => setOpen(false), []);
  useEffect(() => { if (!capabilities?.administrator) setGlobalScope(false); }, [capabilities?.administrator]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setLoading(true); setError('');
    Promise.all([getTaskCapabilities(controller.signal), getTaskNodes(projectId, controller.signal)])
      .then(([catalogue, choices]) => { if (!controller.signal.aborted) { setCapabilities(catalogue); setNodes(choices); } })
      .catch(issue => { if (!controller.signal.aborted) setError(taskError(issue)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [open, projectId, attempt]);
  useEffect(() => {
    if (!open || !nodeId || !definition.file) return;
    const controller = new AbortController();
    setFiles([]); setFilesLoading(true);
    getTaskFiles(projectId, nodeId, controller.signal).then(data => { if (!controller.signal.aborted) setFiles(data); })
      .catch(issue => { if (!controller.signal.aborted) setError(taskError(issue)); })
      .finally(() => { if (!controller.signal.aborted) setFilesLoading(false); });
    return () => controller.abort();
  }, [open, nodeId, definition.file, projectId, attempt]);
  useEffect(() => {
    if (!running) return;
    let active = true;
    const controller = new AbortController();
    let timer;
    const poll = async () => {
      try {
        const current = await getTask(plan.id, controller.signal);
        if (!active) return;
        setPlan(current);
        setStatusUnavailable(false);
        if (current.state === 'RUNNING') timer = setTimeout(poll, 1000);
      } catch (issue) { if (active) { setStatusUnavailable(true); setError(`${taskError(issue)} Refresh status before submitting more work.`); } }
    };
    timer = setTimeout(poll, 500);
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [plan?.id, running, pollAttempt]);
  useEffect(() => {
    onTaskChange?.(`plan:${projectId}`, plan ? { label: definition.label, scope: projectName || projectId,
      active: running, status: statusUnavailable ? 'Status unavailable; reopen to retry' : labels[plan.state], state: statusUnavailable ? 'UNKNOWN' : plan.state, progress: plan.progress } : null);
  }, [plan?.id, plan?.state, progressSequence, running, statusUnavailable, projectId, projectName, definition.label, onTaskChange]);
  useEffect(() => {
    if (!open) return;
    dialog.current?.focus();
    const keydown = event => {
      if (event.key === 'Escape') { event.preventDefault(); close(); }
      if (event.key !== 'Tab') return;
      const controls = dialog.current?.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), summary, a[href]');
      if (!controls?.length) return;
      const first = controls[0], last = controls[controls.length - 1];
      if (event.shiftKey && (window.document.activeElement === first || window.document.activeElement === dialog.current)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (window.document.activeElement === last || window.document.activeElement === dialog.current)) { event.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', keydown);
    const returnFocus = trigger.current;
    return () => { window.removeEventListener('keydown', keydown); returnFocus?.focus(); };
  }, [open, close]);

  const execute = async kind => {
    if (busy.current) return;
    busy.current = true; setPending(kind); setError('');
    try {
      let next;
      if (kind === 'prepare') {
        const workspace = alignment?.capture(projectId);
        draftBaseline.current = workspace?.baseline ?? null;
        next = await proposeTask(buildTaskPlan({ definition, projectId, nodeId, fileName, query, document, cleaning, jobId, jobKind, globalScope, workspace }));
        if (['alignment', 'draft'].includes(definition.id)) {
          setPlan(next);
          next = await runTask(next);
        }
      }
      else if (kind === 'run') next = await runTask(plan);
      else if (kind === 'refresh') { next = await getTask(plan.id); setPollAttempt(value => value + 1); }
      else if (kind === 'cancel') next = await cancelTask(plan.id);
      else if (kind === 'new') {
        if (plan.state === 'AWAITING_CONFIRMATION') await cancelTask(plan.id);
        next = null;
      }
      if (mounted.current) { setPlan(next); setStatusUnavailable(false); }
    } catch (issue) {
      if (mounted.current) {
        if (kind === 'new' && [404, 410].includes(issue?.response?.status)) setPlan(null);
        else { if (kind === 'refresh') setStatusUnavailable(true); setError(taskError(issue)); }
      }
    }
    finally { busy.current = false; if (mounted.current) setPending(''); }
  };
  const prepareFollowUp = async () => {
    if (!followUp || busy.current) return;
    busy.current = true; setPending('prepare'); setError('');
    const nextDefinition = taskDefinitions.find(task => task.id === followUp.action);
    try {
      const next = await proposeTask(buildTaskPlan({ definition: nextDefinition, projectId, ...followUp }));
      if (mounted.current) {
        setAction(followUp.action); setNodeId(followUp.nodeId); setJobId(followUp.jobId); setJobKind(followUp.jobKind); setPlan(next);
      }
    } catch (issue) { if (mounted.current) setError(taskError(issue)); }
    finally { busy.current = false; if (mounted.current) setPending(''); }
  };
  const upload = async event => {
    const file = event.target.files?.[0], version = ++uploadVersion.current;
    setDocument(null); setDocumentName(''); setError('');
    if (!file) return;
    try {
      if (file.size > 900000) throw new Error('Choose a JSON document smaller than 900 KB.');
      const parsed = JSON.parse(await file.text());
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Choose a JSON object.');
      if (mounted.current && version === uploadVersion.current) { setDocument(parsed); setDocumentName(file.name); }
    } catch (issue) { if (mounted.current && version === uploadVersion.current) setError(issue.message); }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(plan, null, 2)], { type: 'application/json' }));
    const anchor = window.document.createElement('a'); anchor.href = url; anchor.download = `agent-plan-${plan.id}.json`;
    anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  if (!enabled && !plan) return null;
  return <>
    <button ref={trigger} type="button" className={Shared.secondaryButton} onClick={() => setOpen(true)}><AccountTreeOutlinedIcon fontSize="small" /> Run a task</button>
    <OverlayWrapper isOpen={open} closeModal={close} modalClassName={ModalStyles.overlayModal} transitionTimeout={modalTransition}>
      <div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={`agent-task-title-${projectId}`} className={`${Shared.modal} ${Styles.modal}`}>
        <header className={ModalStyles.modalHeader}>
          <h3 id={`agent-task-title-${projectId}`} className={ModalStyles.title}><AccountTreeOutlinedIcon fontSize="small" /> Agent tasks</h3>
          <IconButton className={ModalStyles.iconBtn} onClick={close} aria-label="Close agent tasks" title="Close agent tasks" size="small"><CloseIcon fontSize="small" /></IconButton>
        </header>
        <div className={Styles.loadRail}>{(loading || filesLoading || !!pending || (running && !plan.progress)) && <LinearProgress aria-label="Agent task in progress" />}</div>
        <section className={`${ModalStyles.modalContent} ${Shared.content} ${Styles.content}`}>
          <div className={Styles.contextRow}><strong>{projectName || projectId}</strong>
            <label className={Fields.checkbox}><input type="checkbox" checked={technical} disabled={!!pending} onChange={event => setTechnical(event.target.checked)} />Advanced options</label>
          </div>
          {(!reviewingAlignment || technical) && <fieldset className={Styles.form} disabled={!!pending || !!plan || loading}>
            <label className={Fields.field}>Task<select aria-label="Agent task" value={action} onChange={event => {
              setAction(event.target.value); setDocument(null); setDocumentName(''); setError(''); uploadVersion.current++;
            }}>{[...new Set(visibleTasks.map(task => task.group))].map(group => <optgroup key={group} label={group}>
              {visibleTasks.filter(task => task.group === group).map(task => <option key={task.id} value={task.id} disabled={task.id === 'custom' ? !capabilities?.enabled : !descriptors.some(tool => tool.name === task.tool && tool.enabled)}>{task.label}</option>)}
            </optgroup>)}</select></label>
            {definition.node && <label className={Fields.field}>Node<select aria-label="Task node" value={nodeId} onChange={event => { setNodeId(event.target.value); setFileName(''); }}>
              <option value="">Select a node</option>{nodes.map(node => <option key={node.nodeId} value={node.nodeId}>{node.name || node.nodeId}</option>)}
            </select></label>}
            {definition.file && <label className={Fields.field}>Dataset<select aria-label="Task dataset" value={fileName} disabled={!nodeId || filesLoading} onChange={event => setFileName(event.target.value)}>
              <option value="">{filesLoading ? 'Loading datasets...' : 'Select a dataset'}</option>{files.map(file => <option key={file.name} value={file.name}>{file.name}</option>)}
            </select></label>}
            {definition.query && <label className={Fields.field}>Search term<input aria-label="Task search term" value={query} maxLength={500} onChange={event => setQuery(event.target.value)} /></label>}
            {definition.document && <label className={Fields.field}>{definition.document}<input key={action} aria-label={definition.document} type="file" accept=".json,application/json" onChange={upload} />{documentName && <span>{documentName}</span>}</label>}
            {definition.cleaning && <div className={Styles.checks}>{Object.entries(cleaningLabels).map(([key, label]) => <label key={key}><input type="checkbox" checked={!!cleaning[key]} onChange={event => setCleaning(current => ({ ...current, [key]: event.target.checked }))} />{label}</label>)}</div>}
            {definition.id === 'custom' && capabilities?.administrator && <label className={Fields.checkbox}><input type="checkbox" checked={globalScope} onChange={event => setGlobalScope(event.target.checked)} />Global administrator scope</label>}
            {definition.job && technical && <><label className={Fields.field}>Job kind<select aria-label="Job kind" value={jobKind} onChange={event => setJobKind(event.target.value)}>{['DISCOVERY', 'CLEANING', 'HARMONIZATION'].map(kind => <option key={kind}>{kind}</option>)}</select></label>
              <label className={Fields.field}>Job ID<input aria-label="Job ID" value={jobId} maxLength={200} onChange={event => setJobId(event.target.value)} /></label></>}
          </fieldset>}
          {!reviewingAlignment && <div className={Styles.loadStatus} role="status">{loading ? 'Loading available tasks...' : filesLoading ? 'Loading datasets...' : running && !plan.progress ? 'Waiting for specialist results...' : pending ? 'Request in progress...' : ''}</div>}
          {!loading && !taskAvailable && <p>This task is unavailable in this deployment.</p>}
          {definition.workspace && !plan && alignment?.workspaceProject !== projectId && <button type="button" className={Shared.secondaryButton} onClick={() => {
            alignment?.openAlignment(projectId); close();
          }}>Open Alignment to load source variables</button>}
          {definition.warning && <p className={Styles.warning}>{definition.warning}</p>}
          {plan && <section aria-label="Reviewed agent plan" className={Styles.plan}>
            <strong role="status">{labels[plan.state]}</strong>
            {completedDrafts.map(step => <TaskResult key={`${plan.id}:${step.index}`} step={step} technical={technical} plan={plan} baseline={draftBaseline.current} onShow={close} />)}
            {reviewingAlignment ? <details><summary>Agent activity</summary><AgentProgress progress={plan.progress} state={statusUnavailable ? 'UNKNOWN' : plan.state} /></details>
              : <AgentProgress progress={plan.progress} state={statusUnavailable ? 'UNKNOWN' : plan.state} />}
            {(!reviewingAlignment || technical) && <p><strong>Scope: </strong>{plan.scope?.kind === 'GLOBAL' ? 'Global administrator operation; not limited to this project.' : projectName || projectId}</p>}
            {plan.state === 'AWAITING_CONFIRMATION' && <p>Confirm this exact plan before it runs.</p>}
            {(!reviewingAlignment || technical) && <ol>{plan.steps.map((step, index) => <li key={index}><strong>{toolLabel(step.tool)}</strong><span>{effectLabel(descriptors.find(tool => tool.name === step.tool)?.effect)}</span>
              {step.input?.node?.nodeId && <p>Node: {nodes.find(node => node.nodeId === step.input.node.nodeId)?.name || 'Selected node'}</p>}
              {(step.input?.name || step.input?.fileNames) && <p>Dataset: {step.input.name || step.input.fileNames.join(', ')}</p>}
              {step.input?.query && <p>Search term: {step.input.query}</p>}
              <details><summary>Input details</summary><pre>{JSON.stringify(step.input, null, 2)}</pre></details></li>)}</ol>}
            {plan.error && <p role="alert">{plan.error.message}</p>}
            {plan.state === 'SUBMITTED' && <p>The node accepted the job, but processing has not been confirmed complete.</p>}
            {followUp && <button type="button" className={Shared.secondaryButton} disabled={!!pending} onClick={prepareFollowUp}>{followUp.action === 'job-result' ? 'View processing result' : 'Check progress'}</button>}
            {plan.report?.steps?.filter(step => !completedDrafts.includes(step)).map(step => <section key={step.index} aria-label={`Result ${step.index + 1}`} className={Styles.result}>
              <h4>{toolLabel(step.tool)}</h4>{step.error ? <p role="alert">{step.error.message}</p> : <TaskResult step={step} technical={technical} plan={plan} baseline={draftBaseline.current} onShow={close} />}
            </section>)}
            {technical && !!plan.report?.messages?.length && <details><summary>FIPA trace ({plan.report.messages.length})</summary><ol>{plan.report.messages.map((message, index) => <li key={index}>{message.operation}: {message.performative}</li>)}</ol></details>}
          </section>}
          {error && <p className={Shared.error} role="alert">{error}</p>}
          {technical && !loading && capabilities && <details className={Styles.catalogue}><summary>Tool catalogue ({descriptors.length})</summary>{capabilities.specialists.map(specialist => <section key={specialist.role}>
            <h4>{specialist.role}</h4><ul>{specialist.tools.map(tool => <li key={tool.name}><strong>{tool.name}</strong><span>{tool.effect} / {tool.permission}{!tool.enabled && ' / unavailable'}</span><p>{tool.description}</p></li>)}</ul>
          </section>)}{capabilities.gaps?.length > 0 && <section><h4>Not yet supported</h4><ul>{capabilities.gaps.map(gap => <li key={gap.code}>{gap.description}</li>)}</ul></section>}</details>}
        </section>
        <footer className={Shared.footer}>
          {error && !plan && <button type="button" className={Shared.secondaryButton} disabled={!!pending} onClick={() => setAttempt(value => value + 1)}><RefreshIcon fontSize="small" /> Reload choices</button>}
          {plan && <button type="button" className={Shared.secondaryButton} disabled={!!pending} onClick={() => execute('refresh')}><RefreshIcon fontSize="small" /> Refresh status</button>}
          {plan && <button type="button" className={Shared.secondaryButton} onClick={download} title="Download plan and results" aria-label="Download plan and results"><DownloadIcon fontSize="small" /></button>}
          {running ? <button type="button" className={Shared.secondaryButton} disabled={!!pending} onClick={() => execute('cancel')}>Stop task</button>
            : plan?.state === 'AWAITING_CONFIRMATION' ? <>
              <button type="button" className={Shared.secondaryButton} disabled={!!pending} onClick={() => execute('new')}>Discard plan</button>
              <button type="button" className={Shared.primaryButton} disabled={!!pending || !enabled || !planAvailable} aria-busy={pending === 'run'} onClick={() => execute('run')}><span className={Styles.buttonIcon}>{pending === 'run' ? <CircularProgress size={18} color="inherit" /> : <PlayArrowIcon fontSize="small" />}</span> Confirm and run</button>
            </> : plan ? <button type="button" className={Shared.primaryButton} disabled={!!pending} onClick={() => execute('new')}>New task</button>
              : <button type="button" className={Shared.primaryButton} disabled={!!pending || loading || filesLoading || !enabled || !taskAvailable} aria-busy={pending === 'prepare'} onClick={() => execute('prepare')}><span className={Styles.buttonIcon}>{pending === 'prepare' && <CircularProgress size={18} color="inherit" />}</span>{['alignment', 'draft'].includes(definition.id) ? 'Get suggestions' : 'Review plan'}</button>}
        </footer>
      </div>
    </OverlayWrapper>
  </>;
}

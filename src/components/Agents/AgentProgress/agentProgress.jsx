import React from 'react';
import CircularProgress from '@mui/material/CircularProgress';
import LinearProgress from '@mui/material/LinearProgress';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import ScheduleIcon from '@mui/icons-material/Schedule';
import { toolLabel } from '../../../util/agentTasks';
import Styles from './agentProgress.module.css';

const actors = { SYSTEM: 'System', COORDINATOR: 'Coordinator', DISCOVERY: 'Discovery specialist', TERMINOLOGY: 'Terminology specialist', MAPPING: 'Mapping specialist', DATA_PREPARATION: 'Data preparation specialist', HARMONIZATION: 'Harmonization specialist', SEMANTIC_INTEGRATION: 'Semantic integration specialist', PROVENANCE: 'Provenance specialist', ADMINISTRATION: 'Administration specialist' };
const stages = { PLANNED: 'Ready', ASSIGNED: 'Assigned', ACCEPTED: 'Queued', STARTED: 'Working', COMPLETED: 'Finished', SUBMITTED: 'Processing at node', FAILED: 'Failed', CANCELLED: 'Stopped' };
const sequence = progress => progress?.events?.[progress.events.length - 1]?.sequence ?? -1;

function AgentProgress({ progress, state, compact = false }) {
  if (!progress?.events?.length) return null;
  const events = progress.events;
  const latest = new Map();
  events.forEach(event => { if (event.actor !== 'SYSTEM') latest.set(event.actor, event); });
  const recent = events[events.length - 1];
  const percent = progress.totalSteps > 0 ? Math.min(100, Math.max(0, progress.completedSteps / progress.totalSteps * 100)) : 0;
  return <section className={Styles.activity} aria-label="Agent activity">
    <div className={Styles.rail}>{state === 'RUNNING' && <LinearProgress variant="determinate" value={percent} aria-label="Completed plan steps" />}</div>
    {!compact && <h4>Agent activity</h4>}
    <p className={Styles.message} role={compact ? undefined : 'status'}><strong>{actors[recent.actor] || 'Specialist'}: </strong>{recent.message}</p>
    <ul className={Styles.actors}>{[...latest.values()].map(event => {
      const inFlight = ['ASSIGNED', 'ACCEPTED', 'STARTED'].includes(event.stage);
      const active = state === 'RUNNING' && ['ACCEPTED', 'STARTED'].includes(event.stage);
      const status = state === 'UNKNOWN' ? `Last known: ${stages[event.stage] || event.stage}`
        : ['CANCELLED', 'FAILED'].includes(state) && inFlight ? 'Stopped observing' : stages[event.stage] || event.stage;
      return <li key={event.actor}>
        <span className={Styles.icon} aria-hidden="true">{active ? <CircularProgress size={16} color="inherit" /> : event.stage === 'COMPLETED' ? <CheckCircleOutlineIcon fontSize="small" /> : event.stage === 'FAILED' ? <ErrorOutlineIcon fontSize="small" /> : <ScheduleIcon fontSize="small" />}</span>
        <div><div className={Styles.actorLine}><strong>{actors[event.actor] || 'Specialist'}</strong><span>{status}</span></div>
          {event.actor === 'COORDINATOR' ? <span className={Styles.tool}>{event.message}</span> : event.tool && <span className={Styles.tool}>{toolLabel(event.tool)}</span>}
        </div>
      </li>;
    })}</ul>
    {!compact && <details className={Styles.timeline}><summary>Activity history ({events.length})</summary><ol>{events.map(event => <li key={event.sequence}>
      <strong>{actors[event.actor] || 'Specialist'}</strong><span>{event.message}</span>
      <time dateTime={event.at}>{new Date(event.at).toLocaleTimeString()}</time>
    </li>)}</ol></details>}
  </section>;
}

export default React.memo(AgentProgress, (previous, next) => previous.state === next.state && previous.compact === next.compact
  && sequence(previous.progress) === sequence(next.progress) && previous.progress?.updatedAt === next.progress?.updatedAt);

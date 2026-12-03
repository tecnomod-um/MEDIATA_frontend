import React, { useMemo, useState } from 'react';
import PlaylistAddCheckIcon from '@mui/icons-material/PlaylistAddCheck';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import { alignmentDraft, reviewedAlignmentChange } from '../../../util/agentAlignment';
import { useAgentAlignment } from '../../../context/agentAlignmentContext';
import Shared from '../ProjectInspection/projectInspection.module.css';
import Styles from './alignmentDraftReview.module.css';

export default function AlignmentDraftReview({ plan, step, baseline, onShow }) {
  const alignment = useAgentAlignment();
  const result = useMemo(() => {
    try { return { draft: alignmentDraft(plan, step) }; } catch (issue) { return { error: issue.message }; }
  }, [plan, step]);
  const [selected, setSelected] = useState(null), [mode, setMode] = useState('append');
  const [error, setError] = useState(''), [loaded, setLoaded] = useState(false);
  const draft = result.draft;
  if (!draft) return <p role="alert">{result.error}</p>;
  const chosen = selected ?? draft.entries.map((_, index) => index);
  const load = () => {
    try {
      alignment.deliver(reviewedAlignmentChange(draft, chosen, mode, baseline));
      setLoaded(true); setError(''); onShow?.();
    } catch (issue) { setError(issue.message); }
  };
  return <section className={Styles.review} aria-label="Review suggested mappings">
    <p>{draft.entries.length} {draft.entries.length === 1 ? 'suggestion' : 'suggestions'}. Review sources and value rules before loading. Datasets stay unchanged.</p>
    <fieldset disabled={loaded} className={Styles.options}><legend>Load into Alignment</legend>
      <label><input type="radio" name={`alignment-mode-${draft.id}-${step.index}`} checked={mode === 'append'} onChange={() => setMode('append')} />Append</label>
      <label><input type="radio" name={`alignment-mode-${draft.id}-${step.index}`} checked={mode === 'replace'} onChange={() => setMode('replace')} />Replace current mappings</label>
    </fieldset>
    <div className={Styles.selection}>
      <label><input type="checkbox" disabled={loaded || !draft.entries.length} checked={!!draft.entries.length && chosen.length === draft.entries.length}
        onChange={event => setSelected(event.target.checked ? draft.entries.map((_, index) => index) : [])} />Select all ({chosen.length}/{draft.entries.length})</label>
    </div>
    <ul className={Styles.entries}>{draft.entries.map((entry, index) => <li key={index}>
      <label><input type="checkbox" disabled={loaded} checked={chosen.includes(index)} onChange={event => setSelected(event.target.checked ? [...chosen, index] : chosen.filter(item => item !== index))} /><strong>{entry.name}</strong></label>
      {entry.mapping.terminology && <span className={Styles.term} title={entry.mapping.terminology}>SCT {entry.mapping.terminology}</span>}
      <span className={Styles.source}>{[...new Set(entry.references.map(ref => `${ref.groupColumn} (${ref.fileName})`))].join(', ')}</span>
      <details><summary>Value rules</summary>{entry.mapping.groups.map((group, groupIndex) => <dl key={groupIndex}>{group.values.map((value, valueIndex) => <div key={valueIndex}>
        <dt>{String(value.name ?? '')}{value.terminology && <span className={Styles.term}>SCT {value.terminology}</span>}</dt>
        <dd>{value.mapping.map(ref => `${ref.groupColumn}: ${typeof ref.value === 'object' ? JSON.stringify(ref.value) : ref.value}`).join(' | ')}</dd>
      </div>)}</dl>)}</details>
    </li>)}</ul>
    {error && <p role="alert" className={Shared.error}>{error}</p>}
    <div className={Styles.actions}>
      <button type="button" className={Shared.primaryButton} disabled={!alignment || loaded || !chosen.length} onClick={load}><PlaylistAddCheckIcon fontSize="small" />{loaded ? 'Loaded in Alignment' : 'Load selected mappings'}</button>
      {loaded && <button type="button" className={Shared.secondaryButton} disabled={alignment?.workspaceProject !== draft.projectId} onClick={() => {
        try { alignment.process(draft.projectId); setError(''); onShow?.(); } catch (issue) { setError(issue.message); }
      }}><PlayArrowIcon fontSize="small" />Review datasets and run</button>}
    </div>
  </section>;
}

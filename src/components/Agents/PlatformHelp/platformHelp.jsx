import React, { useCallback, useEffect, useRef, useState } from 'react';
import IconButton from '@mui/material/IconButton';
import CircularProgress from '@mui/material/CircularProgress';
import LinearProgress from '@mui/material/LinearProgress';
import CloseIcon from '@mui/icons-material/Close';
import HelpOutlineIcon from '@mui/icons-material/HelpOutline';
import SearchIcon from '@mui/icons-material/Search';
import OverlayWrapper from '../../Common/OverlayWrapper/overlayWrapper';
import { getPlatformHelp, helpTopics } from '../../../util/platformHelp';
import Modal from '../../Alignment/DescriptionModal/descriptionModal.module.css';
import Shared from '../ProjectInspection/projectInspection.module.css';
import Fields from '../DatasetSummary/datasetSummary.module.css';
import Styles from './platformHelp.module.css';

const transition = { enter: 150, exit: 100 };
export default function PlatformHelp() {
  const [open, setOpen] = useState(false), [topic, setTopic] = useState('OVERVIEW'), [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState(null), [loading, setLoading] = useState(false), [error, setError] = useState('');
  const request = useRef(null), trigger = useRef(null), dialog = useRef(null);
  const close = useCallback(() => setOpen(false), []);
  const load = useCallback(async (nextTopic, text = '') => {
    request.current?.abort();
    const controller = new AbortController(); request.current = controller;
    setLoading(true); setError('');
    try { const result = await getPlatformHelp(nextTopic, text, controller.signal); if (!controller.signal.aborted) { setAnswer(result); setTopic(result.topic); } }
    catch (issue) { if (!controller.signal.aborted) setError(issue.response?.status === 401 ? 'Please log in again.' : 'Help could not be loaded. Please try again.'); }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }, []);
  useEffect(() => {
    if (!open) { request.current?.abort(); setLoading(false); }
    else if (!answer) load('OVERVIEW');
  }, [open, answer, load]);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (!open) return;
    dialog.current?.focus();
    const keydown = event => {
      if (event.key === 'Escape') { event.preventDefault(); close(); }
      if (event.key !== 'Tab') return;
      const controls = dialog.current?.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled)');
      if (!controls?.length) return;
      const first = controls[0], last = controls[controls.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog.current)) { event.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', keydown);
    const returnFocus = trigger.current;
    return () => { window.removeEventListener('keydown', keydown); returnFocus?.focus(); };
  }, [open, close]);
  return <>
    <button ref={trigger} className={Shared.secondaryButton} type="button" onClick={() => setOpen(true)}><HelpOutlineIcon fontSize="small" /> Platform help</button>
    <OverlayWrapper isOpen={open} closeModal={close} modalClassName={Modal.overlayModal} transitionTimeout={transition}>
      <div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="platform-help-title" className={`${Shared.modal} ${Styles.modal}`}>
        <header className={Modal.modalHeader}><h3 id="platform-help-title" className={Modal.title}><HelpOutlineIcon fontSize="small" /> Platform help</h3>
          <IconButton className={Modal.iconBtn} onClick={close} aria-label="Close platform help" title="Close platform help" size="small"><CloseIcon fontSize="small" /></IconButton>
        </header>
        <div className={Styles.loadRail}>{loading && <LinearProgress aria-label="Loading platform help" />}</div>
        <section className={`${Modal.modalContent} ${Styles.content}`}>
          <label className={Fields.field}>Topic<select aria-label="Help topic" value={topic} disabled={loading} onChange={event => {
            setTopic(event.target.value); setQuestion(''); load(event.target.value);
          }}>{helpTopics.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
          <form onSubmit={event => { event.preventDefault(); if (question.trim()) load('AUTO', question.trim()); }} className={Styles.question}>
            <label className={Fields.field}>Question<input aria-label="Platform question" value={question} maxLength={500} onChange={event => setQuestion(event.target.value)} placeholder="How do I harmonize datasets?" /></label>
            <button type="submit" className={Shared.secondaryButton} disabled={loading || !question.trim()} aria-busy={loading}><span className={Styles.icon}>{loading ? <CircularProgress size={18} color="inherit" /> : <SearchIcon fontSize="small" />}</span> Find answer</button>
          </form>
          <p className={Styles.notice}>Do not include patient details or credentials.</p>
          {error && <p role="alert" className={Shared.error}>{error}</p>}
          {answer && <section aria-label="Platform help answer"><h4>{answer.title}</h4><p>{answer.explanation}</p>
            <ol>{answer.steps.map(step => <li key={step}>{step}</li>)}</ol>
            {answer.limitations.length > 0 && <><h4>Keep in mind</h4><ul>{answer.limitations.map(item => <li key={item}>{item}</li>)}</ul></>}
            {answer.topic === 'OPTIONAL_SERVICES' && <p>Semantic integration: {answer.semanticIntegrationEnabled ? 'enabled' : 'disabled'}. FHIR interface: {answer.fhirEnabled ? 'enabled' : 'disabled'}.</p>}
          </section>}
        </section>
      </div>
    </OverlayWrapper>
  </>;
}

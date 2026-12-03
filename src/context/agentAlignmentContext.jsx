import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAgentProject } from './agentProjectContext';
import { useNode } from './nodeContext';

const Commands = createContext(null), Activity = createContext(null);
export const useAgentAlignment = () => useContext(Commands);
export const useAgentAlignmentActivity = () => useContext(Activity);

export function AgentAlignmentProvider({ enabled, children }) {
  const navigate = useNavigate();
  const { project } = useAgentProject();
  const { selectedNodes } = useNode() || {};
  const runtime = useRef(null), pending = useRef(null), applied = useRef(new Set());
  const current = useRef(null);
  const generation = useRef({ enabled, value: 0 });
  if (generation.current.enabled !== enabled) generation.current = { enabled, value: generation.current.value + 1 };
  const sessionGeneration = generation.current.value;
  current.current = { enabled, project, selectedNodes, navigate };
  const [workspaceProject, setWorkspaceProject] = useState(null);
  const [activity, setActivity] = useState(null);
  const [status, setStatus] = useState('');
  const [viewRequest, setViewRequest] = useState(0);

  const requireScope = useCallback(change => {
    const state = current.current;
    if (!state.enabled || state.project?.id !== change.projectId) throw new Error('Select the project that owns this draft.');
    if (!change.sources.every(source => state.selectedNodes?.some(node => String(node.nodeId) === source.nodeId)))
      throw new Error('Connect all source nodes before loading this draft.');
  }, []);
  const apply = useCallback((workspace, change) => {
    requireScope(change);
    if (applied.current.has(change.id)) throw new Error('This suggestion has already been loaded.');
    const result = workspace.apply(change);
    applied.current.add(change.id);
    setStatus(`${result.appliedCount} suggested mappings loaded in Alignment. No datasets have been processed.`);
    setViewRequest(value => value + 1);
    return result;
  }, [requireScope]);
  const register = useCallback(workspace => {
    if (!current.current.enabled) return () => {};
    runtime.current = workspace; setWorkspaceProject(workspace.projectId);
    if (pending.current) {
      const change = pending.current; pending.current = null;
      try { apply(workspace, change); } catch (issue) { setStatus(issue.message); }
    }
    return () => { if (runtime.current === workspace) { runtime.current = null; setWorkspaceProject(null); } };
  }, [apply]);
  const capture = useCallback(projectId => {
    if (!current.current.enabled || current.current.project?.id !== projectId || runtime.current?.projectId !== projectId) return null;
    return runtime.current.snapshot();
  }, []);
  const deliver = useCallback(change => {
    requireScope(change);
    if (applied.current.has(change.id)) throw new Error('This suggestion has already been loaded.');
    if (runtime.current) return apply(runtime.current, change);
    if (pending.current) throw new Error('Another alignment draft is waiting to be loaded.');
    pending.current = change;
    setStatus('Opening the approved draft in Alignment...');
    current.current.navigate('/alignment', { state: { projectId: change.projectId, projectName: current.current.project.name } });
    return { pending: true };
  }, [apply, requireScope]);
  const openAlignment = useCallback(projectId => {
    if (!current.current.enabled || current.current.project?.id !== projectId) return;
    current.current.navigate('/alignment', { state: { projectId, projectName: current.current.project.name } });
  }, []);
  const process = useCallback(projectId => {
    if (!current.current.enabled || current.current.project?.id !== projectId || runtime.current?.projectId !== projectId)
      throw new Error('Open the matching Alignment workspace first.');
    runtime.current.reviewProcessing();
    setViewRequest(value => value + 1);
  }, []);
  const report = useCallback(plan => {
    if (!enabled || generation.current.value !== sessionGeneration) return;
    setActivity(previous => {
      const entries = Object.entries(previous || {}).filter(([id]) => id !== plan.id).slice(-15);
      return { ...Object.fromEntries(entries), [plan.id]: plan };
    });
    setStatus(plan.nodeState === 'DONE' ? 'Node processing completed.'
      : plan.state === 'UNKNOWN' || plan.nodeState === 'UNKNOWN' ? 'Processing outcome is unconfirmed. Verify its status before retrying.'
      : plan.state === 'FAILED' || ['FAILED','ERROR'].includes(plan.nodeState) ? 'Processing failed. Review its outcome before trying again.'
      : plan.state === 'CANCELLED' || plan.nodeState === 'CANCELLED' ? 'Delegation stopped. Any already submitted work must still be checked.'
      : plan.needsReview ? 'Processing has not started. Discard its pending plan before submitting another request.'
      : plan.state === 'SUBMITTED' ? 'The node accepted the reviewed processing job.' : 'Delegating approved processing...');
  }, [enabled, sessionGeneration]);
  useEffect(() => {
    if (!enabled) { runtime.current = null; pending.current = null; applied.current.clear(); setWorkspaceProject(null); setActivity(null); setStatus(''); }
  }, [enabled]);
  const commands = useMemo(() => ({ register, capture, deliver, process, openAlignment, report, workspaceProject }),
    [register, capture, deliver, process, openAlignment, report, workspaceProject]);
  const feedback = useMemo(() => ({ activity, status, viewRequest }), [activity, status, viewRequest]);
  return <Commands.Provider value={commands}><Activity.Provider value={feedback}>{children}</Activity.Provider></Commands.Provider>;
}

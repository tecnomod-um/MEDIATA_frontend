import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { UI_VIEWS, uiTargetKey, validateUiIntent } from '../util/safeUiIntent';
import { useAgentProject, useAgentProjectScope } from './agentProjectContext';
import { useNode } from './nodeContext';

const SafeUiIntentContext = createContext(null);
const SafeUiTargetRegistrationContext = createContext(null);
export const useSafeUiIntent = () => useContext(SafeUiIntentContext);

export function SafeUiIntentProvider({ enabled, children }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { project } = useAgentProject();
  const { selectedNodes } = useNode() || {};
  const navigation = useRef({ location, navigate, selectedNodes });
  navigation.current = { location, navigate, selectedNodes };
  const registry = useRef(new Map());
  const selectedElement = useRef(null);
  const [offeredIntent, setOfferedIntent] = useState(null);
  const [pending, setPending] = useState(null);
  const [status, setStatus] = useState('');
  const [requestNumber, setRequestNumber] = useState(0);
  const registerTarget = useCallback((key, target) => {
    if (!key) return () => {};
    const entries = registry.current.get(key) || new Set();
    entries.add(target); registry.current.set(key, entries);
    return () => {
      entries.delete(target); if (!entries.size) registry.current.delete(key);
      if (selectedElement.current === target.element) {
        target.element.removeAttribute('aria-current'); selectedElement.current = null;
      }
    };
  }, []);
  const hasLoadedTarget = useCallback(value => {
    const intent = validateUiIntent(value);
    if (!enabled || !intent || String(project?.id) !== intent.target.projectId) return false;
    return [...(registry.current.get(uiTargetKey(intent.view, intent.target)) || [])]
      .filter(entry => entry.element?.isConnected && !entry.element.closest('[hidden]')).length === 1;
  }, [enabled, project?.id]);
  const offerUiIntent = useCallback(value => {
    const intent = validateUiIntent(value);
    if (!enabled || !intent) return false;
    setOfferedIntent(intent); setStatus(''); return true;
  }, [enabled]);
  const requestUiIntent = useCallback((value, { userRequested = false } = {}) => {
    const { location, navigate, selectedNodes } = navigation.current;
    const intent = validateUiIntent(value);
    if (!enabled || !intent || !userRequested) return false;
    setOfferedIntent(intent);
    if (String(project?.id) !== intent.target.projectId) {
      setStatus('Unavailable in this project. Select the matching project, then try again.'); return false;
    }
    if (Array.isArray(selectedNodes) && !selectedNodes.some(node => String(node.nodeId) === intent.target.nodeId)) {
      setStatus('Unavailable: connect the matching node from Nodes, load its dataset, then try again.'); return false;
    }
    setStatus('Locating feature...');
    setRequestNumber(number => number + 1);
    setPending({ intent, fromKey: location.key });
    if (location.pathname !== UI_VIEWS[intent.view]) navigate(UI_VIEWS[intent.view]);
    return true;
  }, [enabled, project?.id]);
  useEffect(() => {
    if (!pending) return;
    const { intent, fromKey } = pending;
    if (location.pathname !== UI_VIEWS[intent.view]) {
      if (location.key !== fromKey) { setPending(null); setStatus('Navigation cancelled.'); }
      return;
    }
    // Child effects register only mounted targets. Missing data is never implicitly loaded.
    const timer = setTimeout(() => {
      const entries = [...(registry.current.get(uiTargetKey(intent.view, intent.target)) || [])]
        .filter(entry => entry.element?.isConnected && !entry.element.closest('[hidden]'));
      if (entries.length !== 1) setStatus(`Unavailable in the current ${intent.view === 'discovery' ? 'Discovery' : 'Alignment'} view. Load the matching dataset, clear filters and expand its features, then try again.`);
      else {
        selectedElement.current?.removeAttribute('aria-current');
        selectedElement.current?.removeAttribute('data-agent-highlight');
        selectedElement.current = entries[0].element;
        selectedElement.current.setAttribute('aria-current', 'true');
        entries[0].show();
        setStatus(`Selected ${intent.target.featureName} in ${intent.view === 'discovery' ? 'Discovery' : 'Alignment'}.`);
      }
      setPending(null);
    }, 0);
    return () => clearTimeout(timer);
  }, [pending, location.pathname, location.key]);
  useEffect(() => {
    if (!enabled) {
      setPending(null); setOfferedIntent(null); setStatus('');
      selectedElement.current?.removeAttribute('aria-current');
      selectedElement.current?.removeAttribute('data-agent-highlight');
      selectedElement.current = null; registry.current.clear();
    }
  }, [enabled]);
  const value = useMemo(() => ({ offerUiIntent, requestUiIntent, offeredIntent, status, requestNumber, hasLoadedTarget }),
    [offerUiIntent, requestUiIntent, offeredIntent, status, requestNumber, hasLoadedTarget]);
  return <SafeUiTargetRegistrationContext.Provider value={registerTarget}>
    <SafeUiIntentContext.Provider value={value}>{children}</SafeUiIntentContext.Provider>
  </SafeUiTargetRegistrationContext.Provider>;
}

export function useSafeUiTarget(view, reference, onSelect) {
  const registerTarget = useContext(SafeUiTargetRegistrationContext);
  const scope = useAgentProjectScope();
  // Resolve a late automatic scope once, but never relabel mounted data after a manual selection.
  const loadedScope = useRef({ projectId: scope?.projectId, selectionEpoch: scope?.selectionEpoch });
  if (loadedScope.current.projectId == null && scope?.projectId != null
    && loadedScope.current.selectionEpoch === scope.selectionEpoch) loadedScope.current.projectId = scope.projectId;
  const ref = useRef(null), selectRef = useRef(onSelect), timerRef = useRef(null);
  selectRef.current = onSelect;
  const key = uiTargetKey(view, { ...reference, projectId: loadedScope.current.projectId });
  useEffect(() => {
    if (!registerTarget || !key || !ref.current) return;
    const element = ref.current;
    const unregister = registerTarget(key, { element, show: () => {
      selectRef.current?.();
      element.scrollIntoView?.({ block: 'center', inline: 'nearest', behavior: 'instant' });
      element.setAttribute('data-agent-highlight', 'true');
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => element.removeAttribute('data-agent-highlight'), 2200);
    } });
    return () => { unregister(); clearTimeout(timerRef.current); element.removeAttribute('data-agent-highlight'); };
  }, [registerTarget, key]);
  return { ref, 'data-ui-target': key || undefined };
}

export function useDiscoveryUiTarget(feature, inOverview, onClick, isSelected) {
  return useSafeUiTarget('discovery', {
    nodeId: inOverview ? feature.nodeId : undefined, fileName: feature.fileName,
    featureName: feature.originalName || feature.featureName,
  }, () => { if (!isSelected) onClick?.({ additive: true }); });
}

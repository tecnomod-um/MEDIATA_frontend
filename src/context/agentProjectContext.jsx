import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

const AgentProjectContext = createContext(null);
const AgentProjectScopeContext = createContext(null);
export const useAgentProject = () => useContext(AgentProjectContext);
export const useAgentProjectScope = () => useContext(AgentProjectScopeContext);

export function AgentProjectProvider({ enabled, children }) {
  const location = useLocation();
  const navigate = useNavigate();
  const navigation = useRef({ location, navigate });
  navigation.current = { location, navigate };
  const [selectedProject, setSelectedProject] = useState(null);
  const [selectionEpoch, setSelectionEpoch] = useState(0);
  const routeId = location.state?.projectId;
  const routeName = location.state?.projectName || location.state?.selectedProject?.name;
  useEffect(() => {
    if (!enabled) setSelectedProject(null);
    else if (routeId != null) setSelectedProject(current => {
      const next = { id: String(routeId), name: routeName || `Project ${routeId}` };
      return current?.id === next.id && current?.name === next.name ? current : next;
    });
  }, [enabled, routeId, routeName]);
  const projectId = enabled && routeId != null ? String(routeId) : selectedProject?.id;
  const projectName = enabled && routeId != null ? routeName || `Project ${routeId}` : selectedProject?.name;
  const project = useMemo(() => projectId == null ? null : { id: projectId, name: projectName },
    [projectId, projectName]);
  const selectProject = useCallback(next => {
    setSelectionEpoch(epoch => epoch + 1);
    setSelectedProject(next);
    const { location: current, navigate: go } = navigation.current;
    if (current.state?.projectId != null) go(current.pathname, { replace: true,
      state: { ...current.state, projectId: next.id, projectName: next.name } });
  }, []);
  const scope = useMemo(() => ({ projectId: enabled ? project?.id : null, selectionEpoch }),
    [enabled, project?.id, selectionEpoch]);
  const value = useMemo(() => ({ project, selectProject }), [project, selectProject]);
  return <AgentProjectContext.Provider value={value}>
    <AgentProjectScopeContext.Provider value={scope}>
    {children}
    </AgentProjectScopeContext.Provider>
  </AgentProjectContext.Provider>;
}

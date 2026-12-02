import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

const AgentProjectContext = createContext(null);
const AgentProjectScopeContext = createContext(null);
export const useAgentProject = () => useContext(AgentProjectContext);
export const useAgentProjectScope = () => useContext(AgentProjectScopeContext);

export function AgentProjectProvider({ enabled, children }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [selectedProject, setSelectedProject] = useState(null);
  const [selectionEpoch, setSelectionEpoch] = useState(0);
  const routeId = location.state?.projectId;
  const routeName = location.state?.projectName || location.state?.selectedProject?.name;
  useEffect(() => {
    if (!enabled) setSelectedProject(null);
    else if (routeId != null) setSelectedProject({ id: String(routeId), name: routeName || `Project ${routeId}` });
  }, [enabled, routeId, routeName]);
  const project = enabled && routeId != null
    ? { id: String(routeId), name: routeName || `Project ${routeId}` } : selectedProject;
  const selectProject = next => {
    setSelectionEpoch(epoch => epoch + 1);
    setSelectedProject(next);
    if (routeId != null) navigate(location.pathname, { replace: true,
      state: { ...location.state, projectId: next.id, projectName: next.name } });
  };
  const scope = useMemo(() => ({ projectId: enabled ? project?.id : null, selectionEpoch }),
    [enabled, project?.id, selectionEpoch]);
  return <AgentProjectContext.Provider value={{ project, selectProject }}>
    <AgentProjectScopeContext.Provider value={scope}>
    {children}
    </AgentProjectScopeContext.Provider>
  </AgentProjectContext.Provider>;
}

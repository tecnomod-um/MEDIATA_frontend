import React, { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState } from 'react';

const AgentDockContext = createContext(null);
export const useAgentDock = () => useContext(AgentDockContext);

export function AgentDockProvider({ enabled, children }) {
  const [dock, setDock] = useState(null);
  const registerDock = useCallback(value => setDock(value), []);
  const value = useMemo(() => ({ dock: enabled ? dock : null, registerDock, enabled }), [dock, registerDock, enabled]);
  return <AgentDockContext.Provider value={value}>{children}</AgentDockContext.Provider>;
}

export function AgentDockSlot({ active = true, className }) {
  const context = useAgentDock();
  const ref = useRef(null);
  const enabled = !!context?.enabled;
  const register = context?.registerDock;
  useLayoutEffect(() => {
    const element = ref.current;
    if (!active || !enabled || !element || !register) return;
    register(element);
    return () => register(current => current === element ? null : current);
  }, [active, enabled, register]);
  return enabled && active ? <span ref={ref} className={className} aria-hidden="true" /> : null;
}

export function useAgentDockPosition() {
  const dock = useAgentDock()?.dock;
  const [position, setPosition] = useState(null);
  useLayoutEffect(() => {
    if (!dock) { setPosition(null); return; }
    let frame;
    const update = () => {
      const rect = dock.getBoundingClientRect();
      const next = dock.isConnected && rect.width > 0 && rect.left >= 0 && rect.top >= 55
        && rect.right <= window.innerWidth + 1 && rect.bottom <= window.innerHeight + 1
        ? { right: Math.round(window.innerWidth - rect.right), bottom: Math.round(window.innerHeight - rect.bottom) } : null;
      setPosition(current => current?.right === next?.right && current?.bottom === next?.bottom ? current : next);
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(update); };
    const transitionEnd = event => { if (event.target?.contains?.(dock)) schedule(); };
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
    observer?.observe(dock); update();
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, true);
    window.addEventListener('transitionend', transitionEnd, true);
    return () => {
      observer?.disconnect(); cancelAnimationFrame(frame);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('transitionend', transitionEnd, true);
    };
  }, [dock]);
  return position;
}

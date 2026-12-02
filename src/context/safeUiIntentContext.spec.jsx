import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { AgentProjectProvider, useAgentProject } from './agentProjectContext';
import { SafeUiIntentProvider, useSafeUiIntent, useSafeUiTarget } from './safeUiIntentContext';

const reference = { projectId: 'p', nodeId: 'n', fileName: 'cohort.csv', featureName: 'Age' };
const command = { type: 'show-feature', view: 'discovery', target: reference };
let api, projectApi;
function Target({ nodeId = 'n', select }) {
  const target = useSafeUiTarget('discovery', { nodeId, fileName: 'cohort.csv', featureName: 'Age' }, select);
  return <div {...target} data-testid={`target-${nodeId}`}>Age</div>;
}
function Harness({ loaded = true, duplicate = false, select }) {
  api = useSafeUiIntent(); projectApi = useAgentProject();
  const location = useLocation(), navigate = useNavigate();
  return <><output data-testid="path">{location.pathname}</output><output>{api.status}</output>
    <button onClick={() => navigate('/about')}>About</button>
    <button onClick={() => navigate('/discovery', { state: { projectId: 'p', projectName: 'Study' } })}>Resolve route scope</button>
    {loaded && location.pathname === '/discovery' && <><Target select={select} /><Target nodeId="other" />{duplicate && <Target />}</>}
  </>;
}
function setup(props = {}, initialPath = '/discovery', enabled = true, scoped = true) {
  return render(<MemoryRouter initialEntries={[{ pathname: initialPath, state: scoped ? { projectId: 'p', projectName: 'Study' } : undefined }]}>
    <AgentProjectProvider enabled={enabled}><SafeUiIntentProvider enabled={enabled}><Harness {...props} /></SafeUiIntentProvider></AgentProjectProvider>
  </MemoryRouter>);
}
describe('safe navigation intent behavior', () => {
  it('offers future task navigation without moving or selecting anything', () => {
    const select = vi.fn(); setup({ select }, '/about');
    act(() => expect(api.offerUiIntent(command)).toBe(true));
    expect(screen.getByTestId('path')).toHaveTextContent('/about');
    act(() => expect(api.requestUiIntent(command)).toBe(false));
    expect(select).not.toHaveBeenCalled();
  });
  it('selects only the exact loaded target, scrolls and highlights without taking focus', async () => {
    const select = vi.fn(); setup({ select });
    const element = screen.getByTestId('target-n'); element.scrollIntoView = vi.fn();
    screen.getByRole('button', { name: 'About' }).focus();
    const focused = document.activeElement;
    act(() => api.requestUiIntent(command, { userRequested: true }));
    await waitFor(() => expect(select).toHaveBeenCalledOnce());
    expect(element.scrollIntoView).toHaveBeenCalledOnce();
    expect(element).toHaveAttribute('data-agent-highlight', 'true');
    expect(screen.getByTestId('target-other')).not.toHaveAttribute('data-agent-highlight');
    expect(document.activeElement).toBe(focused);
  });
  it('navigates only to the allowlisted view on explicit request', async () => {
    const select = vi.fn(); setup({ select }, '/about');
    act(() => api.requestUiIntent(command, { userRequested: true }));
    await waitFor(() => expect(select).toHaveBeenCalledOnce());
    expect(screen.getByTestId('path')).toHaveTextContent('/discovery');
  });
  it('reports unavailable data and does not invent loading behavior', async () => {
    setup({ loaded: false }, '/about');
    act(() => api.requestUiIntent(command, { userRequested: true }));
    await screen.findByText(/Load the matching dataset, clear filters/);
    expect(screen.getByTestId('path')).toHaveTextContent('/discovery');
  });
  it('refuses ambiguous targets instead of selecting the first match', async () => {
    const select = vi.fn(); setup({ duplicate: true, select });
    act(() => api.requestUiIntent(command, { userRequested: true }));
    await screen.findByText(/Unavailable in the current/);
    expect(select).not.toHaveBeenCalled();
  });
  it('rejects a project mismatch without navigation', () => {
    setup({}, '/about');
    act(() => expect(api.requestUiIntent({ ...command, target: { ...reference, projectId: 'other' } }, { userRequested: true })).toBe(false));
    expect(screen.getByTestId('path')).toHaveTextContent('/about');
    expect(screen.getByText(/Select the matching project/)).toBeInTheDocument();
  });
  it('preserves project scope across unrelated routes', () => {
    setup(); fireEvent.click(screen.getByRole('button', { name: 'About' }));
    expect(projectApi.project).toEqual({ id: 'p', name: 'Study' });
  });
  it('does not reassign already loaded data when the task project changes', async () => {
    const select = vi.fn(); setup({ select });
    act(() => projectApi.selectProject({ id: 'new', name: 'Another study' }));
    act(() => api.requestUiIntent({ ...command, target: { ...reference, projectId: 'new' } }, { userRequested: true }));
    await screen.findByText(/Unavailable in the current/);
    expect(select).not.toHaveBeenCalled();
  });
  it('does not redirect a user who leaves after asking to show a target', async () => {
    setup(); act(() => api.requestUiIntent(command, { userRequested: true }));
    fireEvent.click(screen.getByRole('button', { name: 'About' }));
    await screen.findByText('Navigation cancelled.');
    expect(screen.getByTestId('path')).toHaveTextContent('/about');
  });
  it('rejects unauthenticated task events', () => {
    setup({}, '/about', false);
    act(() => { expect(api.offerUiIntent(command)).toBe(false); expect(api.requestUiIntent(command, { userRequested: true })).toBe(false); });
  });
  it('clears the brief highlight after showing the exact target', () => {
    vi.useFakeTimers();
    try {
      setup();
      act(() => api.requestUiIntent(command, { userRequested: true }));
      act(() => vi.advanceTimersByTime(0));
      expect(screen.getByTestId('target-n')).toHaveAttribute('data-agent-highlight', 'true');
      act(() => vi.advanceTimersByTime(2200));
      expect(screen.getByTestId('target-n')).not.toHaveAttribute('data-agent-highlight');
    } finally { vi.useRealTimers(); }
  });
  it('only advertises report navigation for a unique exact loaded reference', () => {
    setup();
    expect(api.hasLoadedTarget(command)).toBe(true);
    expect(api.hasLoadedTarget({ ...command, target: { ...reference, fileName: 'not-loaded.csv' } })).toBe(false);
    expect(api.hasLoadedTarget({ ...command, view: 'alignment' })).toBe(false);
  });
  it('resolves an initially missing automatic route scope without leaving the target unregistered', async () => {
    const select = vi.fn(); setup({ select }, '/discovery', true, false);
    expect(api.hasLoadedTarget(command)).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Resolve route scope' }));
    act(() => api.requestUiIntent(command, { userRequested: true }));
    await waitFor(() => expect(select).toHaveBeenCalledOnce());
  });
  it('does not label unscoped mounted data after a manual project selection', async () => {
    const select = vi.fn(); setup({ select }, '/discovery', true, false);
    act(() => projectApi.selectProject({ id: 'p', name: 'Study' }));
    act(() => api.requestUiIntent(command, { userRequested: true }));
    await screen.findByText(/Unavailable in the current/);
    expect(select).not.toHaveBeenCalled();
  });
  it('moves aria-current and the transient highlight off the previous target', async () => {
    setup();
    act(() => api.requestUiIntent(command, { userRequested: true }));
    await waitFor(() => expect(screen.getByTestId('target-n')).toHaveAttribute('aria-current', 'true'));
    act(() => api.requestUiIntent({ ...command, target: { ...reference, nodeId: 'other' } }, { userRequested: true }));
    await waitFor(() => expect(screen.getByTestId('target-other')).toHaveAttribute('aria-current', 'true'));
    expect(screen.getByTestId('target-n')).not.toHaveAttribute('aria-current');
    expect(screen.getByTestId('target-n')).not.toHaveAttribute('data-agent-highlight');
  });
});

import React, { useEffect } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { AgentAlignmentProvider, useAgentAlignment, useAgentAlignmentActivity } from './agentAlignmentContext';
vi.mock('./agentProjectContext', () => ({ useAgentProject: () => ({ project: { id: 'p', name: 'Study' } }) }));
vi.mock('./nodeContext', () => ({ useNode: () => ({ selectedNodes: [{ nodeId: 'n' }] }) }));
let api;
function Consumer({ workspace }) {
  api = useAgentAlignment(); const feedback = useAgentAlignmentActivity(); const location = useLocation();
  useEffect(() => workspace ? api.register(workspace) : undefined, [workspace, api.register]);
  return <><span>{location.pathname}</span><p>{feedback.status}</p><span>{Object.keys(feedback.activity || {}).join(',')}</span></>;
}
const change = { id: 'plan:0', projectId: 'p', sources: [{ nodeId: 'n' }] };
const shell = (enabled,workspace) => <MemoryRouter><AgentAlignmentProvider enabled={enabled}><Consumer workspace={workspace} /></AgentAlignmentProvider></MemoryRouter>;

describe('alignment handoff boundary', () => {
  it('ignores late execution feedback from a previous login session', () => {
    const view = render(shell(true,null));
    const previousReport = api.report;
    act(() => previousReport({ id: 'old-private-task', state: 'RUNNING' }));
    expect(screen.getByText('old-private-task')).toBeInTheDocument();
    view.rerender(shell(false,null)); view.rerender(shell(true,null));
    act(() => previousReport({ id: 'old-private-task', state: 'SUBMITTED' }));
    expect(screen.queryByText('old-private-task')).not.toBeInTheDocument();
  });
  it('checks project and connected-node scope before touching a workspace', () => {
    const workspace = { projectId: 'p', apply: vi.fn().mockReturnValue({ appliedCount: 1 }), snapshot: () => ({ projectId: 'p' }) };
    render(shell(true,workspace));
    expect(() => api.deliver({ ...change, projectId: 'other' })).toThrow(/project/);
    expect(() => api.deliver({ ...change, sources: [{ nodeId: 'foreign' }] })).toThrow(/Connect/);
    expect(workspace.apply).not.toHaveBeenCalled();
    act(() => api.deliver(change));
    expect(() => api.deliver(change)).toThrow(/already/);
    expect(workspace.apply).toHaveBeenCalledOnce();
  });
  it('delivers an explicitly approved draft after navigating and mounting Alignment', async () => {
    const view = render(shell(true,null));
    act(() => api.deliver(change));
    expect(screen.getByText('/alignment')).toBeInTheDocument();
    const workspace = { projectId: 'p', apply: vi.fn().mockReturnValue({ appliedCount: 2 }) };
    view.rerender(shell(true,workspace));
    await waitFor(() => expect(workspace.apply).toHaveBeenCalledWith(change));
    expect(screen.getByText(/2 suggested mappings loaded/)).toBeInTheDocument();
    view.rerender(shell(false,workspace));
    expect(() => api.deliver({ ...change, id: 'another' })).toThrow(/project/);
  });
});

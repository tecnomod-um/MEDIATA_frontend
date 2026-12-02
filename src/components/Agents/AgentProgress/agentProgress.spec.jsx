import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import AgentProgress from './agentProgress';

const event = (sequence, actor, stage, message, tool) => ({ sequence, actor, stage, message, tool, at: '2026-12-02T10:00:00Z' });
const progress = {
  totalSteps: 3, completedSteps: 1, updatedAt: '2026-12-02T10:00:00Z',
  events: [event(1, 'COORDINATOR', 'ASSIGNED', 'Assigned the next step to terminology.'),
    event(2, 'DISCOVERY', 'COMPLETED', 'Project inspection finished.', 'discovery.nodes'),
    event(3, 'TERMINOLOGY', 'STARTED', 'Searching terminology.', 'terminology.search')],
};

describe('agent activity feedback', () => {
  it('shows each real actor and its latest state, plus readable coordinator feedback', () => {
    render(<AgentProgress progress={progress} state="RUNNING" />);
    expect(screen.getAllByText('Coordinator').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Assigned the next step to terminology.').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Discovery specialist').length).toBeGreaterThan(0);
    expect(screen.getByText('Finished')).toBeInTheDocument();
    expect(screen.getByText('Working')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Completed plan steps' })).toHaveAttribute('aria-valuenow', '33');
    expect(screen.getByText('Activity history (3)')).toBeInTheDocument();
  });
  it('does not imply work is still being observed after cancellation', () => {
    render(<AgentProgress progress={progress} state="CANCELLED" compact />);
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.getAllByText('Stopped observing')).toHaveLength(2);
    expect(screen.queryByText(/Activity history/)).not.toBeInTheDocument();
  });
  it('marks stale status explicitly and distinguishes remote processing from completion', () => {
    const { rerender } = render(<AgentProgress progress={progress} state="UNKNOWN" />);
    expect(screen.getByText('Last known: Working')).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    rerender(<AgentProgress progress={{ ...progress, events: [event(4, 'HARMONIZATION', 'SUBMITTED', 'Processing continues at the node.', 'datasets.harmonize')] }} state="SUBMITTED" />);
    expect(screen.getByText('Processing at node')).toBeInTheDocument();
    expect(screen.queryByText('Finished')).not.toBeInTheDocument();
  });
});

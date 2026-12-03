import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import AgentTasks from './agentTasks';
import * as tasks from '../../../util/agentTasks';
import { useAgentAlignment } from '../../../context/agentAlignmentContext';
vi.mock('../../../context/agentAlignmentContext', () => ({ useAgentAlignment: vi.fn() }));
vi.mock('../../../util/agentTasks', async original => ({ ...await original(), getTaskCapabilities: vi.fn(), getTaskNodes: vi.fn(), getTaskFiles: vi.fn(), proposeTask: vi.fn(), runTask: vi.fn(), getTask: vi.fn(), cancelTask: vi.fn() }));
const draft = { id: 'plan', fingerprint: 'a'.repeat(64), state: 'AWAITING_CONFIRMATION', steps: [{ tool: 'provenance.export', version: 1, input: { projectId: 'p' } }] };
beforeEach(() => {
  vi.clearAllMocks();
  useAgentAlignment.mockReturnValue(null);
  tasks.getTaskCapabilities.mockResolvedValue({ enabled: true, specialists: [{ role: 'PROVENANCE', tools: [{ name: 'provenance.export', contractVersion: 1, enabled: true, effect: 'READ_ONLY' }] }], gaps: [] });
  tasks.getTaskNodes.mockResolvedValue([{ nodeId: 'n', name: 'Hospital' }]);
  tasks.proposeTask.mockResolvedValue(draft);
  tasks.runTask.mockResolvedValue({ ...draft, state: 'COMPLETED', report: { steps: [{ index: 0, tool: 'provenance.export', result: { content: '{}' } }], messages: [] } });
});
function setup() { render(<><div id="overlay" /><AgentTasks projectId="p" projectName="Study" enabled onTaskChange={vi.fn()} /></>); }
describe('reviewed agent task controls', () => {
  it('gets suggestions from the captured Alignment metadata without applying them or starting processing', async () => {
    const source = { nodeId: 'n', fileName: 'input.csv', column: 'Sex', values: ['F','M'], terminology: 'Sex | 123456' };
    const commands = { capture: vi.fn().mockReturnValue({ projectId: 'p', baseline: 'revision', elementFiles: [source], schema: { type: 'object' } }), deliver: vi.fn() };
    useAgentAlignment.mockReturnValue(commands);
    tasks.getTaskCapabilities.mockResolvedValue({ enabled: true, specialists: [{ role: 'MAPPING', tools: [{ name: 'mappings.suggest', contractVersion: 1, enabled: true, effect: 'COMPUTE' }] }], gaps: [] });
    const suggestion = { ...draft, scope: { kind: 'PROJECT', projectId: 'p' }, steps: [{ tool: 'mappings.suggest', version: 1, input: { elementFiles: [source] } }] };
    tasks.proposeTask.mockResolvedValue(suggestion);
    tasks.runTask.mockResolvedValue({ ...suggestion, state: 'COMPLETED', report: { steps: [{ index: 0, tool: 'mappings.suggest', result: { success: true, hierarchy: [] } }] } });
    setup(); fireEvent.click(screen.getByRole('button', { name: 'Run a task' }));
    await waitFor(() => expect(screen.queryByText('Loading available tasks...')).not.toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Agent task'), { target: { value: 'alignment' } });
    fireEvent.click(screen.getByRole('button', { name: 'Get suggestions' }));
    await screen.findByText('Completed');
    expect(tasks.proposeTask).toHaveBeenCalledWith(expect.objectContaining({ steps: [{ tool: 'mappings.suggest', version: 1,
      input: { elementFiles: [source], schema: '{"type":"object"}' } }] }));
    expect(tasks.runTask).toHaveBeenCalledOnce(); expect(commands.deliver).not.toHaveBeenCalled();
  });
  it('does not execute while preparing a task and runs only after explicit confirmation', async () => {
    setup(); fireEvent.click(screen.getByRole('button', { name: 'Run a task' }));
    await screen.findByRole('option', { name: 'Inspect project provenance' });
    await waitFor(() => expect(screen.queryByText('Loading available tasks...')).not.toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Agent task'), { target: { value: 'provenance' } });
    fireEvent.click(screen.getByRole('button', { name: 'Review plan' }));
    await screen.findByText('Awaiting confirmation');
    expect(tasks.runTask).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm and run' }));
    await screen.findByText('Completed');
    expect(tasks.runTask).toHaveBeenCalledWith(draft);
    fireEvent.click(screen.getByRole('button', { name: 'Close agent tasks' }));
    fireEvent.click(screen.getByRole('button', { name: 'Run a task' }));
    expect(screen.getByText('Completed')).toBeInTheDocument();
    expect(tasks.runTask).toHaveBeenCalledOnce();
    expect(screen.queryByText(/Tool catalogue/)).not.toBeInTheDocument();
    expect(screen.queryByText(/FIPA trace/)).not.toBeInTheDocument();
  });
  it('discards an unexecuted draft before allowing a new task', async () => {
    tasks.cancelTask.mockResolvedValue({ ...draft, state: 'CANCELLED' });
    setup(); fireEvent.click(screen.getByRole('button', { name: 'Run a task' }));
    await waitFor(() => expect(screen.queryByText('Loading available tasks...')).not.toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Agent task'), { target: { value: 'provenance' } });
    fireEvent.click(screen.getByRole('button', { name: 'Review plan' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Discard plan' }));
    await screen.findByRole('button', { name: 'Review plan' });
    expect(tasks.cancelTask).toHaveBeenCalledWith('plan');
    expect(tasks.runTask).not.toHaveBeenCalled();
  });
  it('keeps developer inputs out of the default task menu', async () => {
    setup(); fireEvent.click(screen.getByRole('button', { name: 'Run a task' }));
    await waitFor(() => expect(screen.queryByText('Loading available tasks...')).not.toBeInTheDocument());
    expect(screen.queryByRole('option', { name: 'Review a typed tool plan' })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Check processing job' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Advanced options'));
    expect(screen.getByRole('option', { name: 'Review a typed tool plan' })).toBeInTheDocument();
    expect(screen.getByText('Tool catalogue (1)')).toBeInTheDocument();
  });
});

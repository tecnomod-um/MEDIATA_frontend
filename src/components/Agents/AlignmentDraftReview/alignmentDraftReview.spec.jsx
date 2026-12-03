import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AlignmentDraftReview from './alignmentDraftReview';
const commands = vi.hoisted(() => ({ deliver: vi.fn(), process: vi.fn(), workspaceProject: 'p' }));
vi.mock('../../../context/agentAlignmentContext', () => ({ useAgentAlignment: () => commands }));
const source = { nodeId: 'n', fileName: 'input.csv', column: 'Sex', values: ['F'] };
const mapping = { terminology: 'Sex | 123456', groups: [{ values: [{ name: 'Female', terminology: 'Female | 234567', mapping: [{ nodeId: 'n', fileName: 'input.csv', groupColumn: 'Sex', value: 'F' }] }] }] };
const plan = { id: 'plan', state: 'COMPLETED', scope: { kind: 'PROJECT', projectId: 'p' }, steps: [{ tool: 'mappings.suggest', input: { elementFiles: [source] } }] };
const step = { index: 0, tool: 'mappings.suggest', result: { success: true, hierarchy: [{ Sex: mapping }, { Gender: mapping }] } };
beforeEach(() => vi.resetAllMocks());

describe('alignment suggestion review', () => {
  it('does not apply suggestions on arrival; loads only the user-selected mappings', () => {
    render(<AlignmentDraftReview plan={plan} step={step} baseline="revision" />);
    expect(commands.deliver).not.toHaveBeenCalled();
    expect(screen.getAllByText(/SCT Sex/)).toHaveLength(2);
    fireEvent.click(screen.getByLabelText('Gender'));
    fireEvent.click(screen.getByRole('button', { name: 'Load selected mappings' }));
    expect(commands.deliver).toHaveBeenCalledWith(expect.objectContaining({ projectId: 'p', baseline: 'revision', mode: 'append', hierarchy: [{ Sex: mapping }] }));
    expect(commands.process).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Review datasets and run' }));
    expect(commands.process).toHaveBeenCalledWith('p');
  });
  it('requires explicit replacement and keeps a stale result reviewable without overwriting', () => {
    commands.deliver.mockImplementation(() => { throw new Error('Alignment changed since these suggestions were requested.'); });
    render(<AlignmentDraftReview plan={plan} step={step} baseline="old" />);
    fireEvent.click(screen.getByLabelText('Replace current mappings'));
    fireEvent.click(screen.getByRole('button', { name: 'Load selected mappings' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Alignment changed');
    expect(commands.deliver).toHaveBeenCalledWith(expect.objectContaining({ mode: 'replace' }));
    expect(commands.process).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Load selected mappings' })).toBeEnabled();
  });
  it('prevents an empty selection and an accidental second application', () => {
    render(<AlignmentDraftReview plan={plan} step={step} />);
    fireEvent.click(screen.getByLabelText(/Select all/));
    expect(screen.getByRole('button', { name: 'Load selected mappings' })).toBeDisabled();
    fireEvent.click(screen.getByLabelText('Sex'));
    fireEvent.click(screen.getByRole('button', { name: 'Load selected mappings' }));
    expect(screen.getByRole('button', { name: 'Loaded in Alignment' })).toBeDisabled();
    expect(commands.deliver).toHaveBeenCalledOnce();
  });
});

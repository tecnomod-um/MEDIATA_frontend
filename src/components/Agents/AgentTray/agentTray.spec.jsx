import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import AgentTray from './agentTray';
import { AgentProjectProvider } from '../../../context/agentProjectContext';
import { SafeUiIntentProvider } from '../../../context/safeUiIntentContext';
import { getProjectList } from '../../../util/petitionHandler';
import { getAgentActions, pollProjectInspection, startProjectInspection } from '../../../util/agentInspections';
import { getSummaryDatasets, pollDatasetSummary, startDatasetSummary } from '../../../util/agentSummaries';

vi.mock('../../../util/petitionHandler', () => ({ getProjectList: vi.fn() }));
vi.mock('../../../util/agentInspections', async original => ({ ...await original(),
  getAgentActions: vi.fn(), startProjectInspection: vi.fn(), pollProjectInspection: vi.fn(),
}));
vi.mock('../../../util/agentSummaries', async original => ({ ...await original(),
  getSummaryDatasets: vi.fn(), startDatasetSummary: vi.fn(), pollDatasetSummary: vi.fn(),
}));
let inspectionPoll, summaryPoll;
function Harness() {
  const navigate = useNavigate(), location = useLocation();
  return <><div id="overlay" /><button onClick={() => navigate('/about')}>About view</button>
    <output>{location.pathname}</output><AgentTray /></>;
}
function setup(scoped = true) {
  return render(<MemoryRouter initialEntries={[{ pathname: '/nodes', state: scoped ? { projectId: 'p', projectName: 'Study' } : undefined }]}>
    <AgentProjectProvider enabled><SafeUiIntentProvider enabled><Harness /></SafeUiIntentProvider></AgentProjectProvider>
  </MemoryRouter>);
}
beforeEach(() => {
  vi.clearAllMocks(); inspectionPoll = null; summaryPoll = null;
  getProjectList.mockResolvedValue([{ id: 'p', name: 'Study' }, { id: 'q', name: 'Second study' }]);
  getAgentActions.mockResolvedValue({ enabled: true, actions: [{ id: 'inspect-project' }, { id: 'summarize-dataset' }] });
  startProjectInspection.mockResolvedValue({ id: 'inspection', state: 'RUNNING' });
  startDatasetSummary.mockResolvedValue({ id: 'summary', state: 'RUNNING' });
  getSummaryDatasets.mockResolvedValue([{ nodeId: 'n', nodeName: 'Hospital', fileName: 'cohort.csv' }]);
  pollProjectInspection.mockImplementation(options => { inspectionPoll = options; return new Promise(() => {}); });
  pollDatasetSummary.mockImplementation(options => { summaryPoll = options; return new Promise(() => {}); });
});

describe('shared collapsible Agent panel', () => {
  it('does not request catalogues or projects before opening and shares one catalogue between actions', async () => {
    setup();
    expect(getAgentActions).not.toHaveBeenCalled();
    expect(getProjectList).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Agent' }));
    await screen.findByRole('button', { name: 'Inspect project' });
    expect(getAgentActions).toHaveBeenCalledOnce();
    expect(getProjectList).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'About view' }));
    expect(screen.getByRole('button', { name: 'Agent' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByLabelText('Agent project')).toHaveValue('p');
    expect(getAgentActions).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Close Agent panel' }));
    fireEvent.click(screen.getByRole('button', { name: 'About view' }));
    expect(getAgentActions).toHaveBeenCalledOnce();
    expect(getProjectList).toHaveBeenCalledOnce();
  });
  it('does not advertise executable actions when the master catalogue is disabled', async () => {
    getAgentActions.mockResolvedValue({ enabled: false, actions: [] });
    setup(); fireEvent.click(screen.getByRole('button', { name: 'Agent' }));
    await screen.findByText('Agent actions are unavailable.');
    expect(screen.queryByRole('button', { name: 'Inspect project' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Summarize dataset' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('1 active tasks')).not.toBeInTheDocument();
  });
  it('uses named projects when no route scope is available, supports Escape and restores focus', async () => {
    setup(false);
    const tab = screen.getByRole('button', { name: 'Agent' });
    expect(tab).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(tab);
    await screen.findByRole('option', { name: 'Study' });
    fireEvent.change(screen.getByLabelText('Agent project'), { target: { value: 'p' } });
    await screen.findByRole('button', { name: 'Inspect project' });
    fireEvent.keyDown(screen.getByRole('complementary'), { key: 'Escape' });
    expect(tab).toHaveAttribute('aria-expanded', 'false');
    expect(tab).toHaveFocus();
    fireEvent.click(tab);
    expect(screen.getByLabelText('Agent project')).toHaveValue('p');
  });
  it('keeps inspection observation and results alive while both modal and drawer are closed and routes change', async () => {
    setup(); fireEvent.click(screen.getByRole('button', { name: 'Agent' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Inspect project' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Start inspection' }));
    await waitFor(() => expect(inspectionPoll).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Close inspection' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close Agent panel' }));
    fireEvent.click(screen.getByRole('button', { name: 'About view' }));
    expect(inspectionPoll.signal.aborted).toBe(false);
    expect(screen.getByLabelText('1 active tasks')).toBeInTheDocument();
    act(() => inspectionPoll.onUpdate({ id: 'inspection', state: 'COMPLETED' }));
    fireEvent.click(screen.getByRole('button', { name: 'Agent' }));
    expect(screen.getByText('Completed')).toBeInTheDocument();
    expect(screen.getByLabelText('Agent project')).toHaveValue('p');
    expect(screen.getByText('/about')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Inspect project' }));
    expect(screen.getByRole('button', { name: 'Inspect again' })).toBeInTheDocument();
  });
  it('preserves summary scope, selection and completion across collapsed drawer and project changes', async () => {
    setup(); fireEvent.click(screen.getByRole('button', { name: 'Agent' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Summarize dataset' }));
    await screen.findByRole('option', { name: 'Hospital / cohort.csv' });
    fireEvent.change(screen.getByLabelText('Dataset'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start aggregate overview' }));
    await waitFor(() => expect(summaryPoll).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Close summary' }));
    fireEvent.change(screen.getByLabelText('Agent project'), { target: { value: 'q' } });
    expect(screen.getByText('Study / Hospital / cohort.csv')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close Agent panel' }));
    expect(summaryPoll.signal.aborted).toBe(false);
    act(() => summaryPoll.onUpdate({ id: 'summary', state: 'COMPLETED', report: { features: [{ name: 'Age', type: 'number', count: 10 }] } }));
    fireEvent.click(screen.getByRole('button', { name: 'Agent' }));
    fireEvent.change(screen.getByLabelText('Agent project'), { target: { value: 'p' } });
    fireEvent.click(screen.getByRole('button', { name: 'Summarize dataset' }));
    expect(screen.getByLabelText('Dataset')).toHaveValue('0');
    expect(screen.getByRole('button', { name: 'Run overview again' })).toBeInTheDocument();
    expect(startDatasetSummary).toHaveBeenCalledOnce();
  });
  it('provides a retry when projects cannot be retrieved', async () => {
    getProjectList.mockRejectedValueOnce(new Error('offline'));
    setup(false); fireEvent.click(screen.getByRole('button', { name: 'Agent' }));
    await screen.findByText('Projects could not be loaded.');
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading projects' }));
    await screen.findByRole('option', { name: 'Study' });
  });
});

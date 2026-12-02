import React from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { AgentProjectProvider } from '../../../context/agentProjectContext';
import { SafeUiIntentProvider, useSafeUiIntent } from '../../../context/safeUiIntentContext';
import ContinuousChart from '../../Discovery/ContinuousChart/continuousChart';
import CategoricalChart from '../../Discovery/CategoricalChart/categoricalChart';
import DateChart from '../../Discovery/DateChart/dateChart';
import ColumnSearchList from '../../Alignment/ColumnSearchList/columnSearchList';

vi.mock('react-chartjs-2', () => ({ Bar: React.forwardRef(() => <div />), Line: React.forwardRef(() => <div />) }));
let api;
function Capture() { api = useSafeUiIntent(); return <output>{api.status}</output>; }
function setup(view, children) {
  return render(<MemoryRouter initialEntries={[{ pathname: `/${view}`, state: { projectId: 'p' } }]}>
    <AgentProjectProvider enabled><SafeUiIntentProvider enabled><Capture />{children}</SafeUiIntentProvider></AgentProjectProvider>
  </MemoryRouter>);
}
const feature = { nodeId: 'n', fileName: 'cohort.csv', featureName: 'Age (cohort.csv)', originalName: 'Age',
  histogram: [10], binRanges: ['1-10'], outliers: [], categoryCounts: { One: 10 }, dateHistogram: { '2020-01-01': 10 } };
const command = view => ({ type: 'show-feature', view, target: { projectId: 'p', nodeId: 'n', fileName: 'cohort.csv', featureName: 'Age' } });
it.each(['continuous', 'categorical', 'date'])('selects and highlights the actual %s Discovery feature card', async kind => {
  const onClick = vi.fn();
  const props = { feature, inOverview: true, onClick, showOutliers: true };
  setup('discovery', kind === 'continuous' ? <ContinuousChart {...props} /> : kind === 'categorical'
    ? <CategoricalChart {...props} /> : <DateChart {...props} dateData={feature} dateDataKey={feature.featureName} />);
  const card = screen.getByRole('button', { name: `Chart for ${feature.featureName}` });
  card.scrollIntoView = vi.fn();
  act(() => api.requestUiIntent(command('discovery'), { userRequested: true }));
  await waitFor(() => expect(onClick).toHaveBeenCalledOnce());
  expect(card).toHaveAttribute('data-agent-highlight', 'true');
  expect(card.scrollIntoView).toHaveBeenCalledOnce();
});
it('selects the exact Alignment source item without adding a mapping or opening annotation controls', async () => {
  const click = vi.fn();
  setup('alignment', <ColumnSearchList columnsData={[{ ...feature, column: 'Age' }, { ...feature, nodeId: 'other', column: 'Age' }]}
    handleColumnClick={click} handleDragStart={vi.fn()} />);
  act(() => api.requestUiIntent(command('alignment'), { userRequested: true }));
  await screen.findByText('Selected Age in Alignment.');
  const selected = document.querySelectorAll('[data-agent-highlight="true"]');
  expect(selected).toHaveLength(1);
  expect(selected[0]).toHaveAttribute('data-ui-target', JSON.stringify(['alignment', 'p', 'n', 'cohort.csv', 'Age']));
  expect(selected[0]).toHaveAttribute('aria-current', 'true');
  expect(click).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

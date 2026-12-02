import { describe, it, expect, vi } from 'vitest';
import { buildTaskPlan, taskDefinitions, taskFollowUp, runTask } from './agentTasks';
import api from './axiosSetup';
vi.mock('./axiosSetup', () => ({ default: { post: vi.fn() } }));
const build = (id, fields = {}) => buildTaskPlan({ definition: taskDefinitions.find(task => task.id === id), projectId: 'p', nodeId: 'n', fileName: 'input.csv', ...fields });
describe('agent task contracts', () => {
  it('builds scoped metadata, draft, provenance and cleaning requests without raw rows', () => {
    expect(build('draft', { document: { type: 'object' } }).steps[0]).toEqual({ tool: 'mappings.draft_from_datasets', version: 1,
      input: { node: { nodeId: 'n', projectId: 'p' }, fileNames: ['input.csv'], targetSchema: { type: 'object' }, annotations: [] } });
    expect(build('provenance').steps[0].input).toEqual({ projectId: 'p' });
    expect(build('validate', { cleaning: { trimWhitespace: true } }).steps[0].tool).toBe('cleaning.validate');
    expect(() => build('clean', { cleaning: {} })).toThrow('at least one');
    expect(() => build('variables', { fileName: '' })).toThrow('dataset');
  });
  it('rejects imported node overrides and preserves exact reviewed processing requests', () => {
    expect(() => build('harmonize', { document: { node: {}, fileMappings: {}, mappingSpec: {} } })).toThrow('processing request');
    const body = { fileMappings: { 'mapping.json': ['input.csv'] }, mappingSpec: { specVersion: '2.0.0' } };
    expect(build('harmonize', { document: body }).steps[0].input).toEqual({ ...body, node: { nodeId: 'n', projectId: 'p' } });
  });
  it('requires explicit search and owned job references', () => {
    expect(() => build('snomed', { query: '' })).toThrow('search term');
    expect(build('snomed', { query: ' walking ' }).steps[0].input).toEqual({ query: 'walking' });
    expect(() => build('job-result', { jobKind: 'HARMONIZATION', jobId: '../other' })).toThrow('job ID');
  });
  it('imports only typed steps and never imports scope or approval grants', () => {
    const steps = [{ tool: 'schema.get', version: 1, input: {} }];
    expect(build('custom', { document: { steps } })).toEqual({ scope: { kind: 'PROJECT', projectId: 'p' }, steps });
    expect(build('custom', { document: { steps }, globalScope: true }).scope).toEqual({ kind: 'GLOBAL', projectId: null });
    expect(() => build('custom', { document: { steps, scope: { kind: 'GLOBAL' } } })).toThrow('Scope');
    expect(() => build('custom', { document: { steps: [{ ...steps[0], approval: true }] } })).toThrow('typed plan');
  });
  it('uses the exact reviewed fingerprint and authenticated host-held session', async () => {
    localStorage.setItem('kerberosTGT', 'test-tgt');
    api.post.mockResolvedValue({ data: { id: 'id', steps: [], state: 'RUNNING' } });
    await runTask({ id: 'id', fingerprint: 'reviewed' });
    expect(api.post).toHaveBeenCalledWith('/api/agents/plans/id/run', { fingerprint: 'reviewed' }, expect.objectContaining({ preserveSessionOnForbidden: true, headers: { 'Kerberos-TGT': 'test-tgt' } }));
    localStorage.removeItem('kerberosTGT');
  });
  it('creates progress and result actions only from the current plan owned-job reference', () => {
    const node = { nodeId: 'n', projectId: 'p' };
    const submitted = { state: 'SUBMITTED', steps: [{ tool: 'cleaning.start', input: { node } }], report: { steps: [{ index: 0, tool: 'cleaning.start', result: { accepted: true, jobId: 'job' } }] } };
    expect(taskFollowUp(submitted)).toEqual({ action: 'job-status', nodeId: 'n', jobKind: 'CLEANING', jobId: 'job' });
    const done = { state: 'COMPLETED', steps: [{ input: { node, kind: 'CLEANING', jobId: 'job' } }], report: { steps: [{ index: 0, tool: 'node_jobs.status', result: { state: 'DONE' } }] } };
    expect(taskFollowUp(done).action).toBe('job-result');
    submitted.report.steps[0].error = { message: 'denied' };
    expect(taskFollowUp(submitted)).toBeNull();
    expect(taskFollowUp({ state: 'SUBMITTED', report: submitted.report, steps: [] })).toBeNull();
  });
});

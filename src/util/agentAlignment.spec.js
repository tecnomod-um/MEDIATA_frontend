import { beforeEach, describe, expect, it, vi } from 'vitest';
import { alignmentDraft, alignmentRevision, reviewedAlignmentChange, applyAlignmentChange, runAlignmentProcessing, checkAlignmentProcessing } from './agentAlignment';
import { proposeTask, runTask, getTask } from './agentTasks';
vi.mock('./agentTasks', () => ({ proposeTask: vi.fn(), runTask: vi.fn(), getTask: vi.fn() }));

const source = { nodeId: 'n', fileName: 'input.csv', column: 'Sex', values: ['F','M'], terminology: 'Sex | 123456' };
const mapping = { columns: ['Sex'], groups: [{ column: 'Sex', values: [{ name: 'Female', terminology: 'Female | 234567', mapping: [{ nodeId: 'n', fileName: 'input.csv', groupColumn: 'Sex', value: 'F' }] }] }] };
const plan = () => ({ id: 'plan', state: 'COMPLETED', scope: { kind: 'PROJECT', projectId: 'p' }, steps: [{ tool: 'mappings.suggest', input: { elementFiles: [source], schema: '{"type":"object"}' } }] });
const step = () => ({ index: 0, tool: 'mappings.suggest', result: { success: true, hierarchy: [{ Sex: mapping }] } });
const workspace = () => ({ projectId: 'p', columnsData: [source], mappings: [{ Original: mapping }], schema: { type: 'object' }, temporaryGroups: [], loadedDraft: null });
beforeEach(() => { vi.resetAllMocks(); localStorage.clear(); });

describe('reviewed alignment handoff', () => {
  it('preserves terminology and source/value rules without mutating tool output', () => {
    const report = step(); const draft = alignmentDraft(plan(), report);
    expect(draft.sources[0].terminology).toBe(source.terminology);
    expect(draft.entries[0].mapping.groups[0].values[0].terminology).toContain('Female');
    draft.entries[0].mapping.description = 'user review';
    expect(report.result.hierarchy[0].Sex.description).toBeUndefined();
  });
  it('accepts released metadata returned by node drafting and rejects foreign or missing metadata', () => {
    const prepared = plan(); prepared.steps[0] = { tool: 'mappings.draft_from_datasets', input: { node: { nodeId: 'n' }, fileNames: ['input.csv'], targetSchema: {} } };
    const result = step(); result.tool = prepared.steps[0].tool; result.result.sourceColumns = [source];
    expect(alignmentDraft(prepared,result).sources).toEqual([source]);
    result.result.sourceColumns = [{ ...source, nodeId: 'foreign' }];
    expect(() => alignmentDraft(prepared,result)).toThrow(/reviewed datasets/);
    delete result.result.sourceColumns;
    expect(() => alignmentDraft(prepared,result)).toThrow(/metadata/);
  });
  it('rejects unfinished plans, foreign references, malformed groups and dangerous target keys', () => {
    expect(() => alignmentDraft({ ...plan(), state: 'RUNNING' },step())).toThrow(/completed/);
    const foreign = step(); foreign.result.hierarchy = [{ Foreign: { ...mapping, groups: [{ values: [{ name: 'x', mapping: [{ nodeId: 'other', fileName: 'input.csv', groupColumn: 'Sex' }] }] }] } }];
    expect(() => alignmentDraft(plan(),foreign)).toThrow(/unknown source/);
    expect(() => alignmentDraft(plan(),{ ...step(), result: { success: true, hierarchy: [{ Bad: { groups: [] } }] } })).toThrow(/invalid/);
    const unsafe = step(); unsafe.result.hierarchy = [JSON.parse('{"__proto__":{"groups":[]}}')];
    expect(() => alignmentDraft(plan(),unsafe)).toThrow(/invalid/);
  });
  it('loads only reviewed selections, preserves existing mappings on append and deduplicates exact mappings', () => {
    const current = workspace(), draft = alignmentDraft(plan(),step());
    const change = reviewedAlignmentChange(draft,[0],'append',alignmentRevision(current));
    const next = applyAlignmentChange(current,change);
    expect(next.mappings).toHaveLength(2); expect(current.mappings).toHaveLength(1);
    const after = { ...current, ...next };
    expect(applyAlignmentChange(after,{ ...change, baseline: alignmentRevision(after) }).appliedCount).toBe(0);
    expect(applyAlignmentChange(current,{ ...change, mode: 'replace' }).mappings).toEqual([{ Sex: mapping }]);
    expect(() => reviewedAlignmentChange(draft,[],'append')).toThrow(/Select/);
    expect(() => reviewedAlignmentChange(draft,[0,0],'append')).toThrow(/Select/);
    const conflicting = { ...current, mappings: [{ Sex: { ...mapping, description: 'Existing manual rule' } }] };
    expect(() => applyAlignmentChange(conflicting,{ ...change, baseline: alignmentRevision(conflicting) })).toThrow(/target already/);
  });
  it('blocks stale, cross-project, busy and unsaved editor changes', () => {
    const current = workspace(); const change = reviewedAlignmentChange(alignmentDraft(plan(),step()),[0],'replace',alignmentRevision(current));
    expect(() => applyAlignmentChange({ ...current, schema: { changed: true } },change)).toThrow(/changed/);
    expect(() => applyAlignmentChange({ ...current, projectId: 'other' },change)).toThrow(/another project/);
    expect(() => applyAlignmentChange({ ...current, processing: true },change)).toThrow(/processing/);
    expect(() => applyAlignmentChange({ ...current, temporaryGroups: [source] },change)).toThrow(/Save or clear/);
    expect(() => applyAlignmentChange(current,{ ...change, baseline: null })).toThrow(/changed/);
    expect(() => applyAlignmentChange(current,{ ...change, mode: 'append', schema: { type: 'object', title: 'other' } })).toThrow(/target schema differs/);
  });
  it('can open an empty Alignment workspace with approved source metadata', () => {
    const change = reviewedAlignmentChange(alignmentDraft(plan(),step()),[0],'append',null);
    const next = applyAlignmentChange({ ...workspace(), columnsData: [], mappings: [] },change);
    expect(next.columnsData).toEqual([source]); expect(next.mappings).toEqual([{ Sex: mapping }]);
  });
});

describe('confirmed alignment processing', () => {
  it('does not execute an approved request under a different login session', async () => {
    localStorage.setItem('jwtToken','first-session');
    proposeTask.mockImplementation(async () => {
      localStorage.setItem('jwtToken','second-session');
      return { id: 'processing', state: 'AWAITING_CONFIRMATION' };
    });
    await expect(runAlignmentProcessing('p','n',{ mappingSpec: {} })).rejects.toThrow(/Session changed/);
    expect(runTask).not.toHaveBeenCalled();
  });
  it('reconciles an accepted job through a read-only status tool, never a repeated processing request', async () => {
    const node = { nodeId: 'n', projectId: 'p' };
    const accepted = { id: 'processing', state: 'SUBMITTED', scope: { kind: 'PROJECT', projectId: 'p' },
      steps: [{ tool: 'harmonization.start', input: { node } }], report: { steps: [{ result: { jobId: 'job' } }] } };
    getTask.mockResolvedValue(accepted); proposeTask.mockResolvedValue({ id: 'status' });
    runTask.mockResolvedValue({ state: 'COMPLETED', report: { steps: [{ result: { state: 'DONE', percent: 100 } }] } });
    expect(await checkAlignmentProcessing(accepted)).toMatchObject({ nodeState: 'DONE', nodePercent: 100 });
    expect(proposeTask).toHaveBeenCalledWith({ scope: accepted.scope, steps: [{ tool: 'node_jobs.status', version: 1,
      input: { node, kind: 'HARMONIZATION', jobId: 'job' } }] });
    expect(runTask).toHaveBeenCalledOnce();
  });
  it('exposes an unstarted draft for discard without executing it during refresh', async () => {
    getTask.mockResolvedValue({ id: 'processing', state: 'AWAITING_CONFIRMATION' });
    expect(await checkAlignmentProcessing({ id: 'processing' })).toMatchObject({ needsReview: true });
    expect(runTask).not.toHaveBeenCalled(); expect(proposeTask).not.toHaveBeenCalled();
  });
  it('delegates an exact, project-scoped request and returns the node job, not a false completion', async () => {
    const draft = { id: 'execution', state: 'AWAITING_CONFIRMATION' };
    proposeTask.mockResolvedValue(draft); runTask.mockResolvedValue({ ...draft, state: 'SUBMITTED', report: { steps: [{ result: { accepted: true, jobId: 'job' } }] } });
    const payload = { fileMappings: { 'input.csv': ['data.csv'] }, mappingSpec: { targetSchema: null }, cleaningOptions: { standardizeNumeric: false, numericMode: '' } };
    const feedback = vi.fn(); const result = await runAlignmentProcessing('p','n',payload,feedback);
    expect(proposeTask).toHaveBeenCalledWith({ scope: { kind: 'PROJECT', projectId: 'p' }, steps: [{ tool: 'harmonization.start', version: 1,
      input: { node: { nodeId: 'n', projectId: 'p' }, fileMappings: payload.fileMappings, mappingSpec: { targetSchema: {} }, cleaningOptions: { standardizeNumeric: false } } }] });
    expect(result.data.jobId).toBe('job'); expect(payload.mappingSpec.targetSchema).toBeNull();
    expect(feedback).toHaveBeenCalledTimes(2);
  });
  it('never retries an ambiguous submission and exposes its plan for reconciliation', async () => {
    proposeTask.mockResolvedValue({ id: 'execution', state: 'AWAITING_CONFIRMATION' });
    runTask.mockRejectedValue(new Error('connection lost'));
    const feedback = vi.fn();
    await expect(runAlignmentProcessing('p','n',{ mappingSpec: {} },feedback)).rejects.toThrow(/execution.*retrying/);
    expect(proposeTask).toHaveBeenCalledOnce(); expect(runTask).toHaveBeenCalledOnce();
    expect(feedback).toHaveBeenLastCalledWith(expect.objectContaining({ state: 'UNKNOWN' }));
  });
});

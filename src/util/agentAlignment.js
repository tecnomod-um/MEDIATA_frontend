import { proposeTask, runTask, getTask } from './agentTasks';

const copy = value => JSON.parse(JSON.stringify(value));
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const text = value => typeof value === 'string' && value.trim().length > 0;
export const sourceKey = value => JSON.stringify([value.nodeId, value.fileName, value.column ?? value.groupColumn]);
export const alignmentRevision = value => JSON.stringify([value.columnsData, value.mappings, value.schema, value.temporaryGroups, value.loadedDraft]);

export function alignmentDraft(plan, step) {
  if (plan?.state !== 'COMPLETED' || plan.scope?.kind !== 'PROJECT' || !text(plan.scope.projectId) || step?.error)
    throw new Error('Only a completed, project-scoped suggestion can be reviewed.');
  const inputStep = plan.steps?.[step.index];
  if (!['mappings.suggest', 'mappings.draft_from_datasets'].includes(step.tool) || inputStep?.tool !== step.tool)
    throw new Error('This result is not an alignment suggestion.');
  const input = inputStep.input;
  const sources = step.tool === 'mappings.suggest' ? input.elementFiles : step.result?.sourceColumns;
  if (!Array.isArray(sources) || !sources.length || sources.length > 250 || sources.some(source =>
    !text(source.nodeId) || !text(source.fileName) || !text(source.column) || !Array.isArray(source.values)
      || source.values.length > 500 || source.values.some(value => typeof value !== 'string')))
    throw new Error('Released source-variable metadata is missing or invalid. Request suggestions again.');
  if (step.tool === 'mappings.draft_from_datasets' && sources.some(source => source.nodeId !== input.node?.nodeId || !input.fileNames?.includes(source.fileName)))
    throw new Error('Suggestion sources do not match the reviewed datasets.');
  const keys = new Set(sources.map(sourceKey));
  if (keys.size !== sources.length) throw new Error('Source variables must be unambiguous.');
  const hierarchy = step.result?.hierarchy;
  if (step.result?.success !== true || !Array.isArray(hierarchy)) throw new Error('The suggestion result is invalid.');
  const entries = [];
  for (const group of hierarchy) {
    if (!object(group)) throw new Error('The suggestion hierarchy is invalid.');
    for (const [name, mapping] of Object.entries(group)) {
      if (!text(name) || ['__proto__', 'constructor', 'prototype'].includes(name) || !object(mapping)
        || !Array.isArray(mapping.groups) || !mapping.groups.length || !['standard', 'one-hot', undefined, null].includes(mapping.mappingType))
        throw new Error('A suggested target mapping is invalid.');
      const references = [];
      for (const valueGroup of mapping.groups) {
        if (!Array.isArray(valueGroup.values) || !valueGroup.values.length) throw new Error('A suggested value group is empty.');
        for (const value of valueGroup.values) {
          if (!object(value) || !Array.isArray(value.mapping) || !value.mapping.length) throw new Error('A suggested value has no source.');
          for (const ref of value.mapping) {
            if (!object(ref) || !keys.has(sourceKey(ref))) throw new Error('A suggestion references an unknown source variable.');
            references.push(ref);
          }
        }
      }
      entries.push({ name, mapping, references });
      if (entries.length > 250) throw new Error('Too many suggested mappings.');
    }
  }
  let schema = input.targetSchema ?? input.schema ?? null;
  if (typeof schema === 'string') schema = JSON.parse(schema);
  if (schema !== null && !object(schema)) throw new Error('The target schema is invalid.');
  return copy({ id: `${plan.id}:${step.index}`, projectId: plan.scope.projectId, sources, schema, entries });
}

export function reviewedAlignmentChange(draft, selected, mode, baseline) {
  if (!['append', 'replace'].includes(mode) || !Array.isArray(selected) || !selected.length
    || new Set(selected).size !== selected.length || selected.some(index => !Number.isInteger(index) || !draft.entries[index]))
    throw new Error('Select at least one valid suggested mapping.');
  if (new Set(selected.map(index => draft.entries[index].name)).size !== selected.length)
    throw new Error('Select only one mapping for each target variable.');
  return copy({ id: draft.id, projectId: draft.projectId, sources: draft.sources, schema: draft.schema,
    hierarchy: selected.map(index => ({ [draft.entries[index].name]: draft.entries[index].mapping })), mode, baseline });
}

export function applyAlignmentChange(current, change) {
  if (current.projectId !== change.projectId) throw new Error('This draft belongs to another project.');
  if (current.processing) throw new Error('Wait for the current processing job to finish.');
  if (current.temporaryGroups?.length || current.loadedDraft) throw new Error('Save or clear the current mapping edit before loading suggestions.');
  const hasWorkspace = current.columnsData.length || current.mappings.length;
  if (hasWorkspace && (!change.baseline || change.baseline !== alignmentRevision(current)))
    throw new Error('Alignment changed since these suggestions were requested. Request a fresh review.');
  const normalizeSchema = value => typeof value === 'string' ? JSON.parse(value) : value;
  if (change.mode === 'append' && current.mappings.length && current.schema && change.schema
    && JSON.stringify(normalizeSchema(current.schema)) !== JSON.stringify(normalizeSchema(change.schema)))
    throw new Error('The target schema differs from the current workspace. Use its schema or explicitly replace the mappings.');
  const existing = new Map(current.columnsData.map(source => [sourceKey(source), source]));
  for (const source of change.sources) {
    const previous = existing.get(sourceKey(source));
    if (previous && JSON.stringify(previous.values) !== JSON.stringify(source.values)) throw new Error('Source domains changed. Request suggestions again.');
    if (!previous) existing.set(sourceKey(source), source);
  }
  const already = new Set(current.mappings.map(mapping => JSON.stringify(mapping)));
  const added = change.hierarchy.filter(mapping => !already.has(JSON.stringify(mapping)));
  const targets = new Set(current.mappings.flatMap(mapping => Object.keys(mapping)));
  if (change.mode === 'append' && added.some(mapping => Object.keys(mapping).some(name => targets.has(name))))
    throw new Error('A selected target already has a mapping. Choose replace, or remove the conflicting target first.');
  const mappings = change.mode === 'replace' ? change.hierarchy : [...current.mappings, ...added];
  return { columnsData: [...existing.values()], mappings, schema: change.schema ?? current.schema,
    appliedCount: change.mode === 'replace' ? change.hierarchy.length : added.length };
}

export async function runAlignmentProcessing(projectId, nodeId, payload, onUpdate) {
  const session = localStorage.getItem('jwtToken');
  const requireSession = () => {
    if (localStorage.getItem('jwtToken') !== session) throw new Error('Session changed. No further processing was started; submitted jobs may continue.');
  };
  payload = copy(payload);
  if (payload.mappingSpec?.targetSchema == null) payload.mappingSpec.targetSchema = {};
  if (payload.cleaningOptions && !payload.cleaningOptions.standardizeNumeric && !payload.cleaningOptions.numericMode)
    delete payload.cleaningOptions.numericMode;
  const draft = await proposeTask({ scope: { kind: 'PROJECT', projectId }, steps: [{ tool: 'harmonization.start', version: 1,
    input: { ...payload, node: { nodeId, projectId } } }] });
  requireSession();
  onUpdate?.(draft);
  let plan;
  // An ambiguous start is never retried: the retained draft ID permits reconciliation.
  try { plan = await runTask(draft); }
  catch { onUpdate?.({ ...draft, state: 'UNKNOWN' }); throw new Error(`Processing submission could not be confirmed. Refresh plan ${draft.id} before retrying.`); }
  requireSession(); onUpdate?.(plan);
  const deadline = Date.now() + 45000;
  while (plan.state === 'RUNNING' && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 750));
    requireSession();
    try { plan = await getTask(plan.id); requireSession(); onUpdate?.(plan); }
    catch { onUpdate?.({ ...plan, state: 'UNKNOWN' }); throw new Error(`Status is unavailable. Check plan ${plan.id} before retrying.`); }
  }
  if (plan.state === 'RUNNING') { onUpdate?.({ ...plan, state: 'UNKNOWN' }); throw new Error(`Delegation is still running. Check plan ${plan.id} before retrying.`); }
  const result = plan.report?.steps?.[0];
  if (plan.state !== 'SUBMITTED' || result?.error || !text(result?.result?.jobId))
    throw new Error(plan.error?.message || result?.error?.message || 'Processing was not accepted. Review the agent task before retrying.');
  return { status: 202, data: result.result, agentPlan: plan };
}

export async function checkAlignmentProcessing(previous) {
  const session = localStorage.getItem('jwtToken');
  const requireSession = () => { if (localStorage.getItem('jwtToken') !== session) throw new Error('Session changed.'); };
  const plan = await getTask(previous.id);
  requireSession();
  const base = { ...plan, nodeName: previous.nodeName, needsReview: plan.state === 'AWAITING_CONFIRMATION' };
  if (plan.state !== 'SUBMITTED') return base;
  const input = plan.steps?.[0]?.input, jobId = plan.report?.steps?.[0]?.result?.jobId;
  if (plan.scope?.kind !== 'PROJECT' || plan.steps?.[0]?.tool !== 'harmonization.start' || !input?.node || !text(jobId))
    throw new Error('The confirmed processing job reference is unavailable.');
  const draft = await proposeTask({ scope: plan.scope, steps: [{ tool: 'node_jobs.status', version: 1,
    input: { node: input.node, kind: 'HARMONIZATION', jobId } }] });
  requireSession();
  let check = await runTask(draft);
  requireSession();
  const deadline = Date.now() + 35000;
  while (check.state === 'RUNNING' && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 750)); requireSession(); check = await getTask(check.id); requireSession();
  }
  const result = check.report?.steps?.[0];
  if (check.state !== 'COMPLETED' || result?.error || !text(result?.result?.state))
    throw new Error('The node processing status could not be confirmed. Processing was not resubmitted.');
  return { ...base, nodeState: result.result.state, nodePercent: result.result.percent };
}

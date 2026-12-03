import api from './axiosSetup';

const requestConfig = signal => ({ signal, preserveSessionOnForbidden: true,
  headers: { 'Kerberos-TGT': localStorage.getItem('kerberosTGT') || '' } });
const states = new Set(['AWAITING_CONFIRMATION', 'RUNNING', 'SUBMITTED', 'COMPLETED', 'FAILED', 'CANCELLED']);
export const taskDefinitions = [
  { id: 'alignment', label: 'Suggest mappings for loaded Alignment', group: 'Mapping', tool: 'mappings.suggest', workspace: true },
  { id: 'files', label: 'Browse node datasets', group: 'Discovery', tool: 'node_files.list', node: true },
  { id: 'variables', label: 'Inspect dataset variables', group: 'Discovery', tool: 'datasets.extract_elements', node: true, file: true },
  { id: 'snomed', label: 'Find SNOMED CT concepts', group: 'Terminology', tool: 'terminology.search_snomed', query: true },
  { id: 'ontology', label: 'Find ontology classes', group: 'Terminology', tool: 'ontology.search_classes', query: true },
  { id: 'draft', label: 'Draft harmonization mappings', group: 'Mapping', tool: 'mappings.draft_from_datasets', node: true, file: true, document: 'Target schema (.json)' },
  { id: 'registry', label: 'Find registry transformations', group: 'Mapping', tool: 'semantic_cde.registry_matches', node: true, file: true },
  { id: 'validate', label: 'Validate cleaning options', group: 'Processing', tool: 'cleaning.validate', node: true, file: true, cleaning: true },
  { id: 'clean', label: 'Apply reviewed cleaning', group: 'Processing', tool: 'cleaning.start', node: true, file: true, cleaning: true, warning: 'Cleaning modifies the selected source file in place.' },
  { id: 'harmonize', label: 'Apply reviewed harmonization', group: 'Processing', tool: 'harmonization.start', node: true, advanced: true, document: 'Processing request (.json)', warning: 'The exact mapping specification and file assignments will be applied at the selected node.' },
  { id: 'provenance', label: 'Inspect project provenance', group: 'Provenance', tool: 'provenance.export' },
  { id: 'fdp', label: 'Inspect node FDP metadata', group: 'Provenance', tool: 'nodes.fdp_metadata', node: true },
  { id: 'publish', label: 'Publish node catalogue', group: 'Provenance', tool: 'nodes.fdp_publish', node: true, warning: 'Publishes the current node catalogue to its FDP.' },
  { id: 'job-status', label: 'Check processing job', group: 'Processing', tool: 'node_jobs.status', node: true, job: true, advanced: true },
  { id: 'job-result', label: 'Retrieve processing result', group: 'Processing', tool: 'node_jobs.result', node: true, job: true, advanced: true },
  { id: 'custom', label: 'Review a typed tool plan', group: 'Advanced', document: 'Typed plan (.json)', advanced: true },
];
export const toolLabel = tool => taskDefinitions.find(task => task.tool === tool)?.label || tool.replace(/[._]/g, ' ');
export const effectLabel = effect => ({ READ_ONLY: 'Read only', COMPUTE: 'Computes a result', WRITE: 'Changes data', START_PROCESSING: 'Starts processing' }[effect] || '');

export function taskFollowUp(plan) {
  for (const step of [...(plan?.report?.steps || [])].reverse()) {
    if (step.error) continue;
    const input = plan.steps?.[step.index]?.input;
    if (!input?.node?.nodeId) continue;
    const kind = { 'datasets.profile': 'DISCOVERY', 'datasets.filter': 'DISCOVERY', 'cleaning.start': 'CLEANING', 'harmonization.start': 'HARMONIZATION' }[step.tool];
    if (plan.state === 'SUBMITTED' && kind && step.result?.accepted === true && typeof step.result.jobId === 'string')
      return { action: 'job-status', nodeId: input.node.nodeId, jobKind: kind, jobId: step.result.jobId };
    if (step.tool === 'node_jobs.status' && plan.state === 'COMPLETED' && ['DONE', 'RUNNING', 'QUEUED', 'PENDING'].includes(step.result?.state))
      return { action: step.result.state === 'DONE' ? 'job-result' : 'job-status', nodeId: input.node.nodeId, jobKind: input.kind, jobId: input.jobId };
  }
  return null;
}

export function buildTaskPlan({ definition, projectId, nodeId, fileName, query, document, cleaning, jobId, jobKind, globalScope = false, workspace }) {
  if (!definition || !projectId) throw new Error('Select a task and project.');
  if (definition.id === 'custom') {
    if (!document || Object.keys(document).some(key => key !== 'steps') || !Array.isArray(document.steps)
      || document.steps.length < 1 || document.steps.length > 12 || document.steps.some(step => !step || typeof step !== 'object'
        || Object.keys(step).some(key => !['tool','version','input'].includes(key)) || typeof step.tool !== 'string'
        || !Number.isInteger(step.version) || step.version < 1 || !Object.hasOwn(step, 'input')))
      throw new Error('A typed plan must contain steps with tool, version and input; at most 12 steps. Scope is selected here, not imported.');
    return { scope: globalScope ? { kind: 'GLOBAL', projectId: null } : { kind: 'PROJECT', projectId }, steps: document.steps };
  }
  if (definition.node && !nodeId) throw new Error('Select a node.');
  if (definition.file && !fileName) throw new Error('Select a dataset.');
  const node = { nodeId, projectId };
  let input;
  switch (definition.id) {
    case 'alignment':
      if (!workspace?.elementFiles?.length || workspace.projectId !== projectId) throw new Error('Load source variables in Alignment first.');
      input = { elementFiles: workspace.elementFiles, ...(workspace.schema ? { schema: typeof workspace.schema === 'string' ? workspace.schema : JSON.stringify(workspace.schema) } : {}) }; break;
    case 'files': input = { node, category: 'DATASETS' }; break;
    case 'variables': input = { node, fileNames: [fileName] }; break;
    case 'snomed': case 'ontology':
      if (!query?.trim() || query.length > 500) throw new Error('Enter a search term of at most 500 characters.');
      input = { query: query.trim() }; break;
    case 'draft':
      if (!document || Array.isArray(document) || typeof document !== 'object') throw new Error('Choose a target schema JSON object.');
      input = { node, fileNames: [fileName], targetSchema: document, annotations: [] }; break;
    case 'registry': input = { node, category: 'DATASETS', name: fileName }; break;
    case 'validate': case 'clean':
      if (!cleaning || !Object.values(cleaning).some(value => value === true)) throw new Error('Select at least one cleaning operation.');
      input = { node, category: 'DATASETS', name: fileName, options: cleaning }; break;
    case 'harmonize':
      if (!document?.mappingSpec || !document?.fileMappings || Object.keys(document).some(key => !['mappingSpec', 'fileMappings', 'cleaningOptions'].includes(key)))
        throw new Error('The processing request must contain fileMappings and mappingSpec, with optional cleaningOptions.');
      input = { ...document, node }; break;
    case 'provenance': input = { projectId }; break;
    case 'fdp': input = { node, resource: 'ROOT' }; break;
    case 'publish': input = node; break;
    case 'job-status': case 'job-result':
      if (!/^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,199}$/.test(jobId || '') || jobId.includes('..') || !['DISCOVERY','CLEANING','HARMONIZATION'].includes(jobKind))
        throw new Error('Select the job kind and enter its job ID.');
      input = { node, kind: jobKind, jobId }; break;
    default: throw new Error('Unsupported task.');
  }
  return { scope: { kind: 'PROJECT', projectId }, steps: [{ tool: definition.tool, version: 1, input }] };
}

const checkedPlan = data => {
  if (!data?.id || !states.has(data.state) || !Array.isArray(data.steps)) throw new Error('Invalid agent plan response.');
  return data;
};
export const getTaskCapabilities = async signal => {
  const { data } = await api.get('/api/agents/capabilities', requestConfig(signal));
  if (typeof data?.enabled !== 'boolean' || !Array.isArray(data.specialists)) throw new Error('Invalid agent capability response.');
  return data;
};
export const getTaskNodes = async (projectId, signal) => (await api.get('/nodes/connect/list', { ...requestConfig(signal), params: { projectId } })).data;
export const getTaskFiles = async (projectId, nodeId, signal) => (await api.post('/api/agents/choices/files', { node: { nodeId, projectId }, category: 'DATASETS' }, requestConfig(signal))).data;
export const proposeTask = async request => checkedPlan((await api.post('/api/agents/plans', request, requestConfig())).data);
export const runTask = async plan => checkedPlan((await api.post(`/api/agents/plans/${encodeURIComponent(plan.id)}/run`, { fingerprint: plan.fingerprint }, requestConfig())).data);
export const getTask = async (id, signal) => checkedPlan((await api.get(`/api/agents/plans/${encodeURIComponent(id)}`, requestConfig(signal))).data);
export const cancelTask = async id => checkedPlan((await api.delete(`/api/agents/plans/${encodeURIComponent(id)}`, requestConfig())).data);
export const taskError = error => {
  const data = error?.response?.data;
  if (error?.response?.status === 409) return 'Another plan is active, or the plan changed. Refresh its status or discard it before preparing another.';
  if (error?.response?.status === 404 || error?.response?.status === 410) return 'This plan expired or is no longer available.';
  return typeof data === 'string' ? data : data?.message || error.message || 'The task could not be completed.';
};

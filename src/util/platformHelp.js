import api from './axiosSetup';

export const helpTopics = [
  ['OVERVIEW', 'Getting started'], ['PROJECTS', 'Projects and nodes'], ['DISCOVERY', 'Dataset statistics'],
  ['HARMONIZATION', 'Harmonization and mappings'], ['TERMINOLOGY', 'SNOMED CT annotations'],
  ['PROVENANCE', 'Dataset provenance'], ['PRIVACY', 'Privacy and access'], ['AGENT_TASKS', 'Agent tasks'],
  ['OPTIONAL_SERVICES', 'Optional services'], ['TROUBLESHOOTING', 'Troubleshooting'],
];
export async function getPlatformHelp(topic, question, signal) {
  const { data } = await api.post('/api/agents/help', { topic, question }, { signal, preserveSessionOnForbidden: true });
  if (!data?.title || typeof data.explanation !== 'string' || !Array.isArray(data.steps) || !Array.isArray(data.limitations))
    throw new Error('Platform help is temporarily unavailable.');
  return data;
}

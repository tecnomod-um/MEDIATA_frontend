/** @typedef {{projectId: string, nodeId: string, fileName: string, featureName: string}} FeatureReference */
/** @typedef {{type: 'show-feature', view: 'discovery'|'alignment', target: FeatureReference}} SafeUiIntent */
export const UI_VIEWS = Object.freeze({ discovery: '/discovery', alignment: '/alignment' });

const exactKeys = (value, keys) => value && typeof value === 'object' && !Array.isArray(value)
  && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const identifier = value => (typeof value === 'string' && value.trim().length > 0 && value.length <= 512
  && !/[\u0000-\u001f]/.test(value)) || (typeof value === 'number' && Number.isSafeInteger(value));

/** Normalize only known, data-only commands. No URL, selector or executable payload is accepted. */
export function validateUiIntent(value) {
  if (!exactKeys(value, ['type', 'view', 'target']) || value.type !== 'show-feature'
    || !Object.hasOwn(UI_VIEWS, value.view)
    || !exactKeys(value.target, ['projectId', 'nodeId', 'fileName', 'featureName'])
    || !Object.values(value.target).every(identifier)) return null;
  return Object.freeze({ type: value.type, view: value.view,
    target: Object.freeze(Object.fromEntries(Object.entries(value.target).map(([key, item]) => [key, String(item)]))) });
}

export function uiTargetKey(view, target) {
  const intent = validateUiIntent({ type: 'show-feature', view, target });
  return intent ? JSON.stringify([intent.view, ...['projectId', 'nodeId', 'fileName', 'featureName'].map(key => intent.target[key])]) : null;
}

import { describe, expect, it } from 'vitest';
import { uiTargetKey, validateUiIntent } from './safeUiIntent';

const intent = { type: 'show-feature', view: 'discovery', target: { projectId: 1, nodeId: 2, fileName: 'cohort.csv', featureName: 'Age' } };
describe('safe UI intent validation', () => {
  it('normalizes and freezes exact references', () => {
    const result = validateUiIntent(intent);
    expect(result.target.projectId).toBe('1');
    expect(Object.isFrozen(result.target)).toBe(true);
    expect(Object.isFrozen(result)).toBe(true);
  });
  it.each([
    { ...intent, view: 'https://other.example' }, { ...intent, view: '__proto__' },
    { ...intent, type: 'execute' }, { ...intent, url: '/alignment' },
    { ...intent, selector: '#Age' }, { ...intent, javascript: 'alert(1)' },
    { ...intent, target: { ...intent.target, selector: 'button' } },
    { ...intent, target: { ...intent.target, nodeId: undefined } },
    { ...intent, target: { ...intent.target, featureName: '' } },
    { ...intent, target: { ...intent.target, fileName: ['cohort.csv'] } },
    { ...intent, target: { ...intent.target, projectId: NaN } }, null,
  ])('rejects unknown or malformed command %j', value => expect(validateUiIntent(value)).toBeNull());
  it('separates duplicate names by node, file, project and view without using CSS selectors', () => {
    const key = uiTargetKey(intent.view, intent.target);
    for (const property of ['nodeId', 'fileName', 'projectId', 'featureName']) {
      expect(uiTargetKey(intent.view, { ...intent.target, [property]: 'other' })).not.toBe(key);
    }
    expect(uiTargetKey('alignment', intent.target)).not.toBe(key);
    expect(uiTargetKey('discovery', { ...intent.target, featureName: 'a" ] # . : /' })).toContain('a\\"');
  });
});

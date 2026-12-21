import { expect, it } from 'vite-plus/test';

import { modelPath } from './models.ts';

it('preserves a versioned model name and rejects ambiguous operation paths', () => {
  expect(modelPath('demo-1.5', 'load')).toBe('/v1/models/demo-1.5/load');
  expect(modelPath('demo-1.5', 'unload')).toBe('/v1/models/demo-1.5/unload');

  for (const id of ['.', '..', 'a/b', 'a%2Fb', 'alpha?x', 'alpha#x', 'a'.repeat(513)]) {
    expect(modelPath(id, 'load')).toBeNull();
  }
});

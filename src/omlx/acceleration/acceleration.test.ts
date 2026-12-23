import { expect, it } from 'vite-plus/test';

import { canTune, tuning } from './acceleration.ts';

import type { Acceleration, Tuning } from './acceleration.types.ts';

const original: Tuning = { block: null, draft: null, enabled: false, group: 64, quant: 4, verify: null };
const current: Acceleration = { choices: ['draft'], failed: false, issue: null, revision: 'a'.repeat(64), tuning: original };

it('accepts only changed values from the reviewed choices and known engine modes', () => {
  expect(canTune(current, original)).toBe(false);
  expect(canTune(current, { ...original, enabled: true })).toBe(false);
  expect(canTune(current, { ...original, draft: 'other', enabled: true })).toBe(false);
  expect(canTune(current, { ...original, draft: 'draft', enabled: true })).toBe(true);
  expect(canTune({ ...current, issue: 'conflict' }, { ...original, draft: 'draft' })).toBe(false);
  expect(tuning.safeParse({ ...original, draft: '/private/draft' }).success).toBe(false);
  expect(tuning.safeParse({ ...original, block: 1 }).success).toBe(false);
  expect(tuning.safeParse({ ...original, quant: 3 }).success).toBe(false);
  expect(tuning.safeParse({ ...original, verify: 'unsupported' }).success).toBe(false);
});

import { expect, it } from 'vite-plus/test';

import { activity } from './activity.ts';

it('preserves aggregate readings when per-model details are unavailable', () => {
  const sample = {
    active: 2,
    average: 12.5,
    cache: 0,
    detailError: 'forbidden',
    limit: null,
    loaded: null,
    loading: 0,
    memory: null,
    models: [],
    prefill: null,
    waiting: 1,
  };

  expect(activity.parse(sample)).toEqual(sample);
  expect(activity.safeParse({ ...sample, detailError: 'private server message' }).success).toBe(false);
  expect(activity.safeParse({ ...sample, waiting: null }).success).toBe(false);
});

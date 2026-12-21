import { expect, it } from 'vite-plus/test';

import { health, isLoading } from './health.ts';

it('distinguishes a loading engine from a healthy empty pool and other failures', () => {
  const pool = { current_model_memory: 0, final_ceiling: 1024, loaded_count: 0, model_count: 0 };

  const ready = { default_model: null, engine_pool: pool, status: 'healthy' };

  expect(health.schema.parse(ready)).toEqual(ready);
  expect(isLoading(ready)).toBe(false);
  expect(isLoading({ status: 'loading' })).toBe(true);
  expect(isLoading({ status: 'offline' })).toBe(false);
  expect(health.schema.safeParse({ ...ready, status: 'loading' }).success).toBe(false);
});

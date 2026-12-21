import { expect, it } from 'vite-plus/test';

import { serverStatus, telemetry } from './status.ts';

it('retains zero readings and distinguishes an empty resident list from missing telemetry', () => {
  const counters = { active_requests: 0, models_loading: 0, version: '0.8.7', waiting_requests: 1 };

  const data = { ...counters, avg_generation_tps: null, loaded_models: [], model_memory_used: 0 };

  expect(telemetry.schema.parse(counters)).not.toHaveProperty('loaded_models');
  expect(telemetry.schema.parse(data)).toEqual(data);
  expect(serverStatus.schema.parse(data)).toEqual(counters);
  expect(serverStatus.schema.safeParse({ ...data, active_requests: null }).success).toBe(false);
});

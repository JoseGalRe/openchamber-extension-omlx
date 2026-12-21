import * as z from 'zod/mini';

import { count, metric, modelId } from 'omlx/api/fields/fields.ts';

import type { ServerStatus, Telemetry } from './status.types.ts';
import type { GetEndpoint } from 'omlx/api/api.types.ts';

const counters = z.object({
  active_requests: count,
  models_loading: count,
  version: z.string(),
  waiting_requests: count,
});

export const serverStatus: GetEndpoint<ServerStatus> = {
  path: '/api/status',
  requiresKey: true,
  schema: counters,
};

// An invalid optional metric must not invalidate the independent safety counters.
export const telemetry: GetEndpoint<Telemetry> = {
  ...serverStatus,
  schema: z.extend(counters, {
    avg_generation_tps: metric,
    avg_prefill_tps: metric,
    cache_efficiency: metric,
    loaded_models: z.optional(z.array(modelId).check(z.maxLength(5000))),
    model_memory_max: metric,
    model_memory_used: metric,
  }),
};

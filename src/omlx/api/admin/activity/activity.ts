import * as z from 'zod/mini';

import { count, metric, modelId } from 'omlx/api/fields/fields.ts';

import type { ServerActivity } from './activity.types.ts';
import type { GetEndpoint } from 'omlx/api/api.types.ts';

const activeModels = z.object({
  models: z.array(z.object({
    active_requests: count,
    generating: z.array(z.object({
      elapsed_seconds: metric,
      generated_tokens: metric,
      prompt_tokens: metric,
      tokens_per_second: metric,
    })),
    id: modelId,
    prefilling: z.array(z.unknown()),
    waiting_requests: count,
  })).check(z.maxLength(5000)),
});

export const getServerActivity: GetEndpoint<ServerActivity> = {
  path: '/admin/api/activity',
  requiresKey: true,
  schema: z.object({ active_models: activeModels }),
};

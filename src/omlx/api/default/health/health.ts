import * as z from 'zod/mini';

import { count } from 'omlx/api/fields/fields.ts';

import type { Health } from './health.types.ts';
import type { GetEndpoint } from 'omlx/api/api.types.ts';

export const health: GetEndpoint<Health> = {
  path: '/health',
  requiresKey: false,
  schema: z.object({
    default_model: z.nullable(z.string()),
    engine_pool: z.object({
      current_model_memory: count,
      final_ceiling: count,
      loaded_count: count,
      model_count: count,
    }),
    status: z.literal('healthy'),
  }),
};

/**
 * Distinguishes a documented startup 503 from an unavailable server.
 *
 * @param body Decoded health response.
 *
 * @returns Whether pinned models are still loading.
 */
export function isLoading(body: unknown): boolean {
  return z.object({ status: z.literal('loading') }).safeParse(body).success;
}

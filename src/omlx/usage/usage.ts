import * as z from 'zod/mini';

import { count, modelId } from '../api/fields/fields.ts';

import type { Period, Usage } from './usage.types.ts';

/**
 * Periods accepted by the service and displayed by the frame.
 */
export const periods: readonly Period[] = ['today', 'yesterday', '7d'];

/**
 * Validated calendar range for a saved connection.
 */
export const period: z.ZodMiniType<Period> = z.enum(periods);

const rate = z.nullable(z.number().check(z.nonnegative()));

/**
 * Only the normalized fields needed by the usage view can cross the bridge.
 */
export const usage: z.ZodMiniType<Usage> = z.object({
  available: z.boolean(),
  buckets: z.array(z.object({ label: z.string(), output: count, requests: count })).check(z.minLength(1), z.maxLength(25)),
  cache: rate,
  dropped: count,
  enabled: z.boolean(),
  generation: rate,
  input: count,
  models: z.array(z.object({ id: modelId, output: count, requests: count })).check(z.maxLength(5000)),
  output: count,
  prefill: rate,
  requests: count,
  start: z.iso.date(),
  utc: z.boolean(),
});

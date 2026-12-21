import * as z from 'zod/mini';

import { problems } from '../models/models.ts';

import type { Activity } from './activity.types.ts';

const count = z.int().check(z.nonnegative());
const metric = z.nullable(z.number().check(z.nonnegative()));
const id = z.string().check(z.minLength(1), z.maxLength(512));

const modelActivity = z.object({
  active: count,
  elapsed: metric,
  generated: metric,
  generating: count,
  id,
  prefilling: count,
  prompt: metric,
  requests: z.optional(z.array(z.object({ elapsed: metric, generated: metric, speed: metric }))),
  speed: metric,
  waiting: count,
});

export const activity: z.ZodMiniType<Activity> = z.object({
  active: count,
  average: metric,
  cache: metric,
  detailError: z.nullable(problems),
  limit: metric,
  loaded: z.nullable(z.array(id)),
  loading: count,
  memory: metric,
  models: z.array(modelActivity),
  prefill: metric,
  waiting: count,
});

import * as z from 'zod/mini';

import { contextSize, reasoningLevels } from '../chat/chat.ts';
import { chatSettings } from '../generation/generation.ts';

import type { Command, Job, Model, Problem, Snapshot } from './models.types.ts';

export const PROBLEMS = [
  'duplicate',
  'invalid-origin',
  'replace-key',
  'storage',
  'invalid-server',
  'configuration',
  'missing-key',
  'no-modelscope',
  'unauthorized',
  'forbidden',
  'loading',
  'unreachable',
  'timeout',
  'invalid-data',
  'busy',
  'stale',
  'rejected',
  'invalid-recipe',
  'unsafe-replacement',
  'unchanged',
  'unknown',
  'host',
] as const;

export const problems: z.ZodMiniType<Problem> = z.enum(PROBLEMS);

const model: z.ZodMiniType<Model> = z.object({
  actionable: z.boolean(),
  chat: z.boolean(),
  context: z.optional(contextSize),
  hidden: z.optional(z.enum(['restorable', 'restricted'])),
  id: z.string(),
  images: z.optional(z.boolean()),
  loaded: z.boolean(),
  loading: z.boolean(),
  nativeContext: z.optional(contextSize),
  output: z.optional(contextSize),
  pinned: z.boolean(),
  reasoningLevels: z.optional(reasoningLevels),
  settings: z.optional(chatSettings),
});

export const command: z.ZodMiniType<Command> = z.strictObject({
  action: z.enum(['load', 'unload']),
  id: z.string().check(z.minLength(1), z.maxLength(512)),
  origin: z.string(),
});

export const job: z.ZodMiniType<Job> = z.object({
  command,
  error: z.nullable(problems),
  jobId: z.string(),
  status: z.enum(['pending', 'done', 'failed']),
});

const count = z.int().check(z.nonnegative());

export const snapshot: z.ZodMiniType<Snapshot> = z.object({
  active: z.nullable(count),
  catalogError: z.nullable(problems),
  defaultModel: z.nullable(z.string()),
  inventoryError: z.nullable(problems),
  job: z.nullable(job),
  limit: count,
  loaded: count,
  memory: count,
  models: z.array(model),
  origin: z.string(),
  statusError: z.nullable(problems),
  total: count,
  version: z.nullable(z.string()),
});

/**
 * Checks model eligibility and server activity before a change.
 *
 * @param view Latest successful inspection.
 * @param item Inventory entry.
 *
 * @returns Whether a residency change is safe to offer.
 */
export function canChange(view: Snapshot, item: Model): boolean {
  return !view.inventoryError && !view.statusError && view.active === 0 && view.models.every((m) => !m.loading)
    && item.actionable && (!item.loaded || !item.pinned) && view.job?.status !== 'pending';
}

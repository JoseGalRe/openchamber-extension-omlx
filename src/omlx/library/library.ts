import * as z from 'zod/mini';

import { count, modelId } from '../api/fields/fields.ts';
import { isSimpleId } from '../chat/chat.ts';

import type { LibraryPage, LibraryRequest, Transfer } from './library.types.ts';

const id = modelId.check(z.refine(isSimpleId));
const revision = z.string().check(z.regex(/^[a-f0-9]{64}$/));
const hub = z.enum(['hf', 'ms']);
const identifier = modelId.check(z.refine((value) => value.split('/').length === 2 && value.split('/').every(isSimpleId)));

const repository = { hub, repo: identifier };

const search = z.strictObject({
  format: z.enum(['all', 'gguf', 'mlx']),
  hub,
  maxParams: z.optional(count),
  maxSize: z.optional(count),
  minParams: z.optional(count),
  minSize: z.optional(count),
  query: z.string().check(z.maxLength(200)),
  sort: z.enum(['created', 'downloads', 'trending']),
});

export const libraryRequest: z.ZodMiniType<LibraryRequest> = z.union([
  z.strictObject({ search }),
  z.strictObject({ detail: z.strictObject(repository) }),
  z.strictObject({ download: z.strictObject({ ...repository, revision }) }),
  z.strictObject({ tasks: z.literal(true) }),
  z.strictObject({ task: z.strictObject({ ...repository, action: z.enum(['cancel', 'forget', 'retry']), id }) }),
  z.strictObject({ disk: z.enum(['list', 'updates']) }),
  z.strictObject({ remove: z.strictObject({ id, revision }) }),
  z.strictObject({ rediscover: z.literal(true) }),
]);

export const transfer: z.ZodMiniType<Transfer> = z.object({
  ...repository,
  id,
  progress: z.number().check(z.minimum(0), z.maximum(100)),
  received: count,
  speed: z.number().check(z.nonnegative()),
  status: z.enum(['pending', 'downloading', 'completed', 'failed', 'cancelled']),
  total: count,
});

const installed = z.object({
  id: modelId,
  name: modelId,
  repo: z.nullable(modelId),
  revision,
  size: count,
  state: z.enum(['auxiliary', 'available', 'protected', 'resident']),
});

const free = z.nullable(count);

export const libraryPage: z.ZodMiniType<LibraryPage> = z.union([
  z.object({
    matches: z.array(z.object({ ...repository, installed: z.boolean(), params: z.nullish(count), size: count })),
  }),
  z.object({
    detail: z.object({
      ...repository,
      free,
      size: count,
      updates: z.array(modelId),
      variants: z.array(z.object({ label: modelId, revision, size: count })),
    }),
  }),
  z.object({ tasks: z.array(transfer) }),
  z.object({
    disk: z.object({
      checked: z.nullable(count),
      failed: count,
      free,
      models: z.array(installed),
      updates: z.array(modelId),
    }),
  }),
]);

/**
 * Scope a task identifier to the downloader that created it.
 *
 * @param task Server task.
 *
 * @returns Stable identity across polls on one server.
 */
export function taskKey(task: Transfer): string {
  return `${task.hub}:${task.id}`;
}

/**
 * Identify a transfer that may still write to disk.
 *
 * @param task Current server task.
 *
 * @returns Whether the downloader still owns the files.
 */
export function isActive(task: Transfer): boolean {
  return task.status === 'pending' || task.status === 'downloading';
}

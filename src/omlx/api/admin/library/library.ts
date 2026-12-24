import { createHash } from 'node:crypto';

import * as z from 'zod/mini';

import { serverStatus } from 'omlx/api/default/status/status.ts';
import { count, modelId } from 'omlx/api/fields/fields.ts';
import { isSimpleId } from 'omlx/chat/chat.ts';
import { isActive, libraryRequest, taskKey, transfer } from 'omlx/library/library.ts';

import { benchmarks, listPolicies } from '../policy/policy.ts';

import type { LibraryTransport, Selection } from './library.types.ts';
import type { Result } from 'omlx/client/client.types.ts';
import type {
  Hub,
  Installed,
  LibraryPage,
  LibraryRequest,
  Repository,
  Search,
  Transfer,
  TransferAction,
} from 'omlx/library/library.types.ts';
import type { Problem } from 'omlx/models/models.types.ts';

const available = z.object({ available: z.boolean() });
const capacity = z.object({ disk: z.object({ free_bytes: count }) });

const local = z.object({
  models: z.array(z.object({
    display_name: modelId,
    name: modelId,
    path: z.string(),
    repo_id: z.nullable(modelId),
    size: count,
  })).check(z.maxLength(5000)),
});

const entry = z.object({ params: z.nullish(count), repo_id: modelId, size: count });
const results = z.array(entry).check(z.maxLength(500));
const matches = z.object({ models: results });

const suggestions = z.pipe(
  z.object({ popular: results, trending: results }),
  z.transform(({ popular, trending }) => ({ models: [...trending, ...popular] })),
);

const file = z.object({
  group: z.nullish(modelId),
  kind: z.optional(z.string()),
  local: z.optional(z.boolean()),
  mmproj: z.nullish(modelId),
  name: modelId,
  size: count,
});

const info = z.object({
  disk_free: z.optional(count),
  download_all_size: z.optional(count),
  files: z.array(file).check(z.maxLength(10_000)),
  layout: z.optional(z.string()),
  repo_id: modelId,
  size: count,
  unsupported_reason: z.nullish(z.string()),
  update_files: z.optional(z.array(modelId)),
});

const changes = z.object({
  checked: count,
  failed: z.array(modelId),
  updates: z.record(modelId, z.object({ files: count, size: count })),
});

const fingerprint = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

const isRepository = (repository: string) => libraryRequest.safeParse({ detail: { hub: 'hf', repo: repository } }).success;

function ggufGroups(data: z.infer<typeof info>) {
  const groups = new Map<string, Set<string>>();

  for (const row of data.files) {
    if (row.kind !== 'gguf' || row.local) {
      continue;
    }

    const name = row.group ?? row.name;
    const group = groups.get(name) ?? new Set<string>();

    group.add(row.name);

    if (row.mmproj) {
      group.add(row.mmproj);
    }

    groups.set(name, group);
  }

  return groups;
}

function selection(data: z.infer<typeof info>, target: Repository): Selection[] {
  const rows = new Map(data.files.map((row) => [row.name, row]));

  function option(label: string, size: number, files: null | string[]): Selection {
    const manifest = files?.map((name) => rows.get(name)) ?? data.files;

    return { files, label, revision: fingerprint([target.hub, target.repo, label, size, manifest]), size };
  }

  if (data.unsupported_reason || data.repo_id !== target.repo || data.files.length !== rows.size) {
    return [];
  }

  if (!data.update_files?.length && (target.hub === 'ms' || data.layout === 'safetensors')) {
    return [option(target.repo, data.download_all_size ?? data.size, null)];
  }

  const groups = data.update_files?.length
    ? new Map([[target.repo, new Set(data.update_files)]])
    : ggufGroups(data);

  const variants: Selection[] = [];

  for (const [label, group] of groups) {
    const files = [...group].toSorted((left, right) => left.localeCompare(right));

    let size = 0;

    for (const name of files) {
      const row = rows.get(name);

      if (!row || !name.split('/').every(isSimpleId)) {
        return [];
      }

      size += row.size;
    }

    variants.push(option(label, size, files));
  }

  return variants;
}

function taskList(hub: Hub) {
  const task = z.pipe(z.object({
    downloaded_size: count,
    progress: z.number(),
    repo_id: modelId,
    speed_bps: z.number(),
    status: z.string(),
    task_id: modelId,
    total_size: count,
  }), z.transform((raw) => ({
    hub,
    id: raw.task_id,
    progress: raw.progress,
    received: raw.downloaded_size,
    repo: raw.repo_id,
    speed: raw.speed_bps,
    status: raw.status,
    total: raw.total_size,
  })));

  return z.pipe(z.object({ tasks: z.array(task).check(z.maxLength(5000)) }), z.transform((raw, context) => {
    const result = z.array(transfer).safeParse(raw.tasks);

    if (result.success) {
      return { tasks: result.data };
    }

    context.issues.push({ code: 'custom', input: raw, message: 'Invalid task' });

    return z.NEVER;
  }));
}

function filters(search: Search) {
  const { format, hub, query, sort } = search;
  const params = new URLSearchParams({ mlx_only: String(format === 'mlx') });

  if (hub === 'hf') {
    params.set('model_format', format);

    if (query) {
      for (const key of ['minSize', 'maxSize', 'minParams', 'maxParams'] as const) {
        const value = search[key];

        if (value !== undefined) {
          params.set(key.replace('Size', '_size').replace('Params', '_params'), String(value));
        }
      }
    }
  }

  if (query) {
    params.set('q', query);
    params.set('sort', sort);
    params.set('limit', '50');
  }

  return params.toString();
}

function failure(error: Problem): Result<never> {
  return { error, value: null };
}

/**
 * Browse a selected server and reconcile administrative changes against fresh reads.
 *
 * @param transport Authenticated transport bound to one origin.
 * @param input Validated request from the local service.
 *
 * @returns An allowlisted library view or the reason it could not be verified.
 */
export async function library(transport: LibraryTransport, input: LibraryRequest): Promise<Result<LibraryPage>> {
  const { get, write } = transport;

  function read<T>(path: `/${string}`, schema: z.ZodMiniType<T>, body?: string) {
    return get({ path, requiresKey: true, schema }, body)();
  }

  function downloader() {
    return read('/admin/api/ms/status', available);
  }

  async function catalog(search: Search): Promise<Result<LibraryPage>> {
    const { hub, query } = search;

    if (hub === 'ms') {
      const status = await downloader();

      if (!status.value?.available) {
        return failure(status.error ?? 'no-modelscope');
      }
    }

    const [result, disk] = await Promise.all([
      read(`/admin/api/${hub}/${query ? 'search' : 'recommended'}?${filters(search)}`, query ? matches : suggestions),
      read('/admin/api/hf/models', local),
    ]);

    if (result.error) {
      return result;
    }

    const installed = new Set(disk.value?.models.map((model) => model.repo_id));
    const unique = new Map(result.value.models.map((model) => [model.repo_id, model]));

    return {
      error: null,
      value: {
        matches: unique.values().filter((model) => isRepository(model.repo_id)).map((model) => ({
          hub,
          installed: installed.has(model.repo_id),
          params: model.params,
          repo: model.repo_id,
          size: model.size,
        })).toArray(),
      },
    };
  }

  async function transfers(): Promise<Result<Transfer[]>> {
    const [hf, status] = await Promise.all([read('/admin/api/hf/tasks', taskList('hf')), downloader()]);

    if (hf.error) {
      return hf;
    }

    if (status.error) {
      return status;
    }

    const tasks = hf.value.tasks;

    if (status.value.available) {
      const ms = await read('/admin/api/ms/tasks', taskList('ms'));

      if (ms.error) {
        return ms;
      }

      tasks.push(...ms.value.tasks);
    }

    return { error: null, value: tasks };
  }

  async function idle(): Promise<null | Problem> {
    const [status, ...checks] = await Promise.all([get(serverStatus)(), ...benchmarks.map((endpoint) => get(endpoint)())]);

    if (status.error) {
      return status.error;
    }

    const state = status.value;

    return state.active_requests || state.waiting_requests || state.models_loading
      || checks.some((check) => check.error || check.value)
      ? 'busy'
      : null;
  }

  async function inventory(): Promise<Result<Installed[]>> {
    const [disk, policies] = await Promise.all([read('/admin/api/hf/models', local), get(listPolicies)()]);

    if (disk.error) {
      return disk;
    }

    if (policies.error) {
      return policies;
    }

    const models = new Map(policies.value.models.map((model) => [model.id, model]));

    function state(id: string): Installed['state'] {
      const model = models.get(id);

      if (model?.is_helper || model?.is_dflash_draft) {
        return 'auxiliary';
      }

      if (model?.loaded || model?.is_loading) {
        return 'resident';
      }

      return !model || model.pinned || model.is_default || !isSimpleId(id) ? 'protected' : 'available';
    }

    const files = disk.value.models.map((row) => ({
      id: row.name,
      name: row.display_name,
      repo: row.repo_id,
      revision: fingerprint(row),
      size: row.size,
      state: state(row.name),
    }));

    return { error: null, value: files };
  }

  async function storage(check: boolean, removed?: string): Promise<Result<LibraryPage>> {
    const result = await inventory();

    if (result.error) {
      return result;
    }

    if (result.value.some((model) => model.id === removed)) {
      return failure('unknown');
    }

    const models = result.value;
    const repositories = models.flatMap((model) => model.repo && isRepository(model.repo) ? [model.repo] : []);
    const space = await read('/admin/api/hf/recommendations', capacity);
    const free = space.value?.disk.free_bytes || null;

    if (!check) {
      return { error: null, value: { disk: { checked: null, failed: 0, free, models, updates: [] } } };
    }

    const updates = await read('/admin/api/hf/updates', changes, JSON.stringify({ repo_ids: repositories }));

    if (updates.error) {
      return updates;
    }

    const { checked, failed, updates: found } = updates.value;

    return { error: null, value: { disk: { checked, failed: failed.length, free, models, updates: Object.keys(found) } } };
  }

  async function verifyTask(
    before: Transfer[],
    target: Repository,
    action: 'cancel' | 'download' | 'forget' | 'retry',
    error: null | Problem,
    id?: string,
  ): Promise<Result<LibraryPage>> {
    if (error && error !== 'unknown') {
      return failure(error);
    }

    const after = await transfers();
    const tasks = after.value;

    if (!tasks) {
      return failure('unknown');
    }

    const match = tasks.find((task) => task.hub === target.hub && task.id === id);
    const previous = new Set(before.map((task) => taskKey(task)));
    const verified = action === 'forget' || action === 'cancel'
      ? (action === 'forget' ? !match : match?.status === 'cancelled')
      : tasks.some((task) => task.hub === target.hub && task.repo === target.repo && !previous.has(taskKey(task)));

    return verified ? { error: null, value: { tasks } } : failure('unknown');
  }

  async function details(target: Repository, revision?: string): Promise<Result<LibraryPage>> {
    const { hub, repo: repository } = target;
    const key = hub === 'hf' ? 'repo_id' : 'model_id';
    const result = await read(`/admin/api/${hub}/model-info?${key}=${encodeURIComponent(repository)}`, info);

    if (result.error) {
      return result;
    }

    const data = result.value;
    const choices = selection(data, target);
    const free = data.disk_free || null;
    const updates = data.update_files ?? [];

    if (!revision) {
      const variants = choices.map(({ label, revision: hash, size }) => ({ label, revision: hash, size }));

      return { error: null, value: { detail: { free, hub, repo: repository, size: data.size, updates, variants } } };
    }

    const choice = choices.find((item) => item.revision === revision);

    return !choice || (free !== null && choice.size > free) ? failure('stale') : download(target, choice, updates);
  }

  async function checkDestination(repository: string, canReplace: boolean): Promise<null | Problem> {
    const disk = await inventory();

    if (disk.error) {
      return disk.error;
    }

    const existing = disk.value.filter((model) => model.repo === repository || repository.endsWith(`/${model.id}`));

    return existing.some((model) => model.state !== 'available' || model.repo !== repository || !canReplace) ? 'busy' : null;
  }

  async function download(target: Repository, choice: Selection, updates: string[]): Promise<Result<LibraryPage>> {
    const { hub, repo: repository } = target;
    const conflict = await checkDestination(repository, updates.length > 0);

    if (conflict) {
      return failure(conflict);
    }

    const before = await transfers();

    if (before.error) {
      return before;
    }

    const issue = await idle();

    if (issue || before.value.some((task) => isActive(task) && task.repo === repository)) {
      return failure(issue ?? 'busy');
    }

    const key = hub === 'hf' ? 'repo_id' : 'model_id';
    const body = JSON.stringify({ [key]: repository, ...(choice.files && { files: choice.files }) });
    const error = await write(`/admin/api/${hub}/download`, 'POST', body);

    return verifyTask(before.value, target, 'download', error);
  }

  async function changeTask(before: Transfer[], target: TransferAction) {
    const { action, hub, id } = target;
    const task = before.find((item) => item.hub === hub && item.id === id && item.repo === target.repo);
    const isCancelling = action === 'cancel';

    if (!task || isActive(task) !== isCancelling || (action === 'retry' && task.status === 'completed')) {
      return failure('stale');
    }

    if (action === 'retry') {
      if (before.some((item) => isActive(item) && item.repo === target.repo)) {
        return failure('busy');
      }

      const conflict = await checkDestination(target.repo, true);

      if (conflict) {
        return failure(conflict);
      }

      const issue = await idle();

      if (issue) {
        return failure(issue);
      }
    }

    const error = action === 'forget'
      ? await write(`/admin/api/${hub}/task/${id}`, 'DELETE')
      : await write(`/admin/api/${hub}/${action}/${id}`, 'POST');

    return verifyTask(before, target, action, error, id);
  }

  async function changeDisk(tasks: Transfer[], target?: Pick<Installed, 'id' | 'revision'>): Promise<Result<LibraryPage>> {
    if (tasks.some((task) => isActive(task))) {
      return failure('busy');
    }

    if (target) {
      const disk = await inventory();

      if (!disk.value?.some((model) => model.id === target.id && model.revision === target.revision
        && model.state === 'available')) {
        return failure(disk.error ?? 'stale');
      }
    }

    const issue = await idle();

    if (issue) {
      return failure(issue);
    }

    const removed = target?.id;
    const path = removed ? `/admin/api/hf/models/${removed}` : '/admin/api/reload';
    const error = await write(path, removed ? 'DELETE' : 'POST');

    if (error && (!removed || error !== 'unknown')) {
      return failure(error);
    }

    const after = await storage(false, removed);

    return after.error ? failure('unknown') : after;
  }

  if ('search' in input) {
    return catalog(input.search);
  }

  if ('disk' in input) {
    return storage(input.disk === 'updates');
  }

  if ('detail' in input) {
    return details(input.detail);
  }

  if ('download' in input) {
    return details(input.download, input.download.revision);
  }

  const current = await transfers();

  if (current.error) {
    return current;
  }

  if ('tasks' in input) {
    return { error: null, value: { tasks: current.value } };
  }

  if ('task' in input) {
    return changeTask(current.value, input.task);
  }

  return changeDisk(current.value, 'remove' in input ? input.remove : undefined);
}

import { afterEach, assert, expect, it, vi } from 'vite-plus/test';

import { createApi } from 'omlx/api/api.ts';

import type { LibraryRequest, Repository, Search } from 'omlx/library/library.types.ts';

const origin = 'https://studio.test';
const base = '/admin/api';
const repository = 'studio/demo';

const hf: Repository = { hub: 'hf', repo: repository };
const ms: Repository = { hub: 'ms', repo: repository };
const search: Search = { format: 'mlx', hub: 'hf', query: '', sort: 'trending' };

const entry = { repo_id: repository, size: 512 };
const file = { name: 'model.safetensors', size: 512 };
const detail = { ...entry, disk_free: 1024, download_all_size: 512, files: [file], layout: 'safetensors' };
const pending = {
  downloaded_size: 0,
  error: 'private error',
  progress: 0,
  repo_id: repository,
  speed_bps: 0,
  status: 'pending',
  task_id: 'first',
  total_size: 0,
};

const model = { id: 'demo', is_default: false, is_loading: false, loaded: false, model_type: 'llm', pinned: false };
const disk = { display_name: 'demo', name: 'demo', path: '/private/demo', repo_id: repository, size: 512 };
const idle = { active_requests: 0, models_loading: 0, version: '0.8.8', waiting_requests: 0 };
const target = { ...hf, id: 'first' };
const failed = { ...pending, status: 'failed' };

afterEach(() => {
  vi.restoreAllMocks();
});

function server() {
  const replies = new Map<string, unknown[]>([
    ['/api/status', [idle]],
    ['/hf/model-info', [detail]],
    ['/hf/models', [{ models: [] }]],
    ['/hf/recommended', [{ popular: [entry], trending: [entry] }]],
    ['/hf/tasks', [{ tasks: [] }]],
    ['/models', [{ models: [model] }]],
    ['/ms/model-info', [{ ...entry, files: [file] }]],
    ['/ms/status', [{ available: true }]],
    ['/ms/tasks', [{ tasks: [] }]],
  ]);

  const calls: string[] = [];
  const writes: string[] = [];

  vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
    const url = new URL(String(input));
    const path = url.pathname.replace(base, '');

    expect(init?.headers).toBeInstanceOf(Headers);
    expect(init?.redirect).toBe('manual');
    calls.push(path + url.search);

    if (init?.method !== 'GET') {
      writes.push(`${init?.method} ${path} ${String(init?.body ?? '')}`.trim());
    }

    const responses = replies.get(path);
    const body = responses && responses.length > 1 ? responses.shift() : responses?.[0];

    const response = typeof body === 'number'
      ? Response.json({}, { status: body })
      : Response.json(body ?? { queue: [], running: false, success: true });

    return Promise.resolve(response);
  });

  const { library } = createApi({ apiKey: 'demo-key', origin }, new AbortController().signal).admin;

  async function review(input = hf) {
    const { value: page } = await library({ detail: input });

    assert(page && 'detail' in page);

    const variant = page.detail.variants[0];

    assert.isDefined(variant);

    return { download: { ...input, revision: variant.revision } };
  }

  async function remove() {
    const { value: page } = await library({ disk: 'list' });

    assert(page && 'disk' in page);

    const item = page.disk.models[0];

    assert.isDefined(item);

    return { remove: { id: item.id, revision: item.revision } };
  }

  return { calls, library, remove, replies, review, writes };
}

it('deduplicates recommendations, marks installed models and limits filters to the selected source', async () => {
  const { calls, library, replies } = server();

  replies.set('/hf/models', [{ models: [disk] }]);
  expect(await library({ search })).toMatchObject({ value: { matches: [{ ...hf, installed: true }] } });
  replies.set('/hf/search', [{ models: [entry, { ...entry, repo_id: '../demo' }] }]);
  replies.set('/hf/models', [403]);

  expect(await library({ search: { ...search, maxParams: 10, minSize: 1, query: 'one & two' } }))
    .toMatchObject({ value: { matches: [{ ...hf, installed: false }] } });

  expect(calls).toContain(
    '/hf/search?mlx_only=true&model_format=mlx&min_size=1&max_params=10&q=one+%26+two&sort=trending&limit=50',
  );

  replies.set('/ms/search', [{ models: [entry] }]);

  expect(await library({ search: { ...search, hub: 'ms', minSize: 5, query: 'demo' } }))
    .toMatchObject({ value: { matches: [{ ...ms }] } });

  expect(calls).toContain('/ms/search?mlx_only=true&q=demo&sort=trending&limit=50');

  replies.set('/ms/status', [{ available: false }, 403]);

  expect(await library({ search: { ...search, hub: 'ms' } })).toHaveProperty('error', 'no-modelscope');
  expect(await library({ search: { ...search, hub: 'ms' } })).toHaveProperty('error', 'forbidden');

  replies.set('/hf/recommended', [403]);

  expect(await library({ search })).toHaveProperty('error', 'forbidden');
});

it('reviews GGUF split files together with their projector and never accepts invented files', async () => {
  const { library, replies, review, writes } = server();

  const part = { group: 'demo', kind: 'gguf', mmproj: 'vision.gguf', name: 'b.gguf', size: 5 };
  const files = [part, { ...part, name: 'a.gguf' }, { name: 'vision.gguf', size: 1 }, { ...file, local: true }];

  replies.set('/hf/model-info', [{ ...detail, files, layout: 'gguf' }]);

  expect(await library({ detail: hf })).toMatchObject({ value: { detail: { variants: [{ label: 'demo', size: 11 }] } } });

  const reviewed = await review();

  replies.set('/hf/tasks', [{ tasks: [failed] }, { tasks: [failed, { ...pending, task_id: 'next' }] }]);

  expect(await library(reviewed)).toHaveProperty('error', null);
  expect(writes).toEqual(['POST /hf/download {"repo_id":"studio/demo","files":["a.gguf","b.gguf","vision.gguf"]}']);

  replies.set('/hf/model-info', [{ ...detail, files: [part], layout: 'gguf' }]);

  expect(await library(reviewed)).toHaveProperty('error', 'stale');

  replies.set('/hf/model-info', [{ ...detail, files: [{ ...part, name: '../demo.gguf' }], layout: 'gguf' }]);

  expect(await library({ detail: hf })).toMatchObject({ value: { detail: { variants: [] } } });

  replies.set('/hf/model-info', [{ ...detail, files: [{ kind: 'gguf', name: 'a.gguf', size: 42 }], layout: 'gguf' }]);

  expect(await library({ detail: hf })).toMatchObject({ value: { detail: { variants: [{ label: 'a.gguf' }] } } });
});

it('blocks unsupported, redirected, malformed, changed and oversized downloads', async () => {
  const { library, replies, review, writes } = server();

  const reviewed = await review();

  for (const patch of [
    { unsupported_reason: 'incompatible' },
    { repo_id: 'studio/other' },
    { files: [file, file] },
    { layout: 'other' },
    { files: [{ ...file, name: 'replacement.safetensors' }] },
    { download_all_size: 513 },
    { disk_free: 256 },
  ]) {
    replies.set('/hf/model-info', [{ ...detail, ...patch }]);
    expect(await library(reviewed)).toHaveProperty('error', 'stale');
  }

  replies.set('/hf/model-info', [403]);

  expect(await library(reviewed)).toHaveProperty('error', 'forbidden');
  expect(writes).toEqual([]);
});

it('verifies ModelScope downloads against new tasks and strips raw task errors', async () => {
  const { calls, library, replies, review, writes } = server();
  const reviewed = await review(ms);

  replies.set('/ms/tasks', [{ tasks: [] }, { tasks: [pending] }]);

  const result = await library(reviewed);

  expect(result).toMatchObject({ value: { tasks: [{ ...ms, id: 'first', status: 'pending' }] } });
  expect(JSON.stringify(result)).not.toContain('private error');
  expect(writes).toEqual(['POST /ms/download {"model_id":"studio/demo"}']);
  expect(calls).toContain(`/ms/model-info?model_id=${encodeURIComponent(repository)}`);
});

it('refuses ambiguous replacements and checks changed files before updating a known repository', async () => {
  const { library, replies, review, writes } = server();

  replies.set('/hf/models', [{ models: [disk] }]);
  expect(await library(await review())).toHaveProperty('error', 'busy');
  replies.set('/hf/model-info', [{ ...detail, update_files: [file.name] }]);

  const reviewed = await review();

  replies.set('/models', [{ models: [{ ...model, loaded: true }] }, { models: [model] }]);

  expect(await library(reviewed)).toHaveProperty('error', 'busy');

  replies.set('/hf/models', [{ models: [{ ...disk, repo_id: 'other/demo' }] }, { models: [disk] }]);

  expect(await library(reviewed)).toHaveProperty('error', 'busy');

  replies.set('/hf/tasks', [{ tasks: [] }, { tasks: [pending] }]);

  expect(await library(reviewed)).toHaveProperty('error', null);
  expect(writes).toEqual(['POST /hf/download {"repo_id":"studio/demo","files":["model.safetensors"]}']);
});

it('checks disk metadata and activity again before creating a task', async () => {
  const { library, replies, review, writes } = server();

  const reviewed = await review();

  replies.set('/hf/models', [403, { models: [] }]);

  expect(await library(reviewed)).toHaveProperty('error', 'forbidden');

  replies.set('/hf/tasks', [403, { tasks: [pending] }, { tasks: [] }]);

  expect(await library(reviewed)).toHaveProperty('error', 'forbidden');
  expect(await library(reviewed)).toHaveProperty('error', 'busy');

  replies.set('/api/status', [403, { ...idle, waiting_requests: 1 }, { ...idle, models_loading: 1 }]);

  expect(await library(reviewed)).toHaveProperty('error', 'forbidden');
  expect(await library(reviewed)).toHaveProperty('error', 'busy');
  expect(await library(reviewed)).toHaveProperty('error', 'busy');

  expect(writes).toEqual([]);
});

it('reads transfers only from available downloaders and rejects malformed or partial responses', async () => {
  const { library, replies } = server();

  replies.set('/ms/status', [{ available: false }, 403, { available: true }]);
  replies.set('/ms/tasks', [403, { tasks: [{ ...pending, status: 'other' }] }]);

  expect(await library({ tasks: true })).toMatchObject({ value: { tasks: [] } });
  expect(await library({ tasks: true })).toHaveProperty('error', 'forbidden');
  expect(await library({ tasks: true })).toHaveProperty('error', 'forbidden');
  expect(await library({ tasks: true })).toHaveProperty('error', 'invalid-data');
});

it('verifies cancel, retry and history removal and never repeats an uncertain write', async () => {
  const { library, replies, writes } = server();
  const cancelled = { ...pending, status: 'cancelled' };
  const complete = { ...pending, status: 'completed' };
  const cancel: LibraryRequest = { task: { ...target, action: 'cancel' } };
  const retry: LibraryRequest = { task: { ...target, action: 'retry' } };
  const forget: LibraryRequest = { task: { ...target, action: 'forget' } };

  replies.set('/hf/tasks', [{ tasks: [pending] }, { tasks: [cancelled] }]);
  replies.set('/hf/cancel/first', [500]);

  expect(await library(cancel)).toHaveProperty('error', null);
  expect(await library(cancel)).toHaveProperty('error', 'stale');

  replies.set('/hf/tasks', [{ tasks: [cancelled, { ...pending, task_id: 'other' }] }, { tasks: [cancelled] }]);

  expect(await library(retry)).toHaveProperty('error', 'busy');

  replies.set('/hf/models', [{ models: [disk] }, { models: [] }]);
  replies.set('/models', [{ models: [{ ...model, loaded: true }] }, { models: [model] }]);

  expect(await library(retry)).toHaveProperty('error', 'busy');

  replies.set('/api/status', [{ ...idle, active_requests: 1 }, idle]);

  expect(await library(retry)).toHaveProperty('error', 'busy');

  replies.set('/hf/tasks', [{ tasks: [cancelled] }, { tasks: [{ ...pending, task_id: 'second' }] }]);

  expect(await library(retry)).toHaveProperty('error', null);
  expect(await library(retry)).toHaveProperty('error', 'stale');

  replies.set('/hf/tasks', [{ tasks: [complete] }, { tasks: [complete] }, { tasks: [] }]);

  expect(await library(retry)).toHaveProperty('error', 'stale');
  expect(await library(forget)).toHaveProperty('error', null);

  expect(writes).toEqual(['POST /hf/cancel/first', 'POST /hf/retry/first', 'DELETE /hf/task/first']);

  replies.set('/hf/tasks', [{ tasks: [pending] }, 403, { tasks: [pending] }]);

  expect(await library(cancel)).toHaveProperty('error', 'unknown');
  expect(await library(cancel)).toHaveProperty('error', 'unknown');

  replies.set('/hf/cancel/first', [403]);

  expect(await library(cancel)).toHaveProperty('error', 'forbidden');
});

it('classifies disk entries and limits update checks to known repositories', async () => {
  const { library, replies, writes } = server();

  const models = [
    model,
    { ...model, id: 'helper', is_helper: true },
    { ...model, id: 'draft', is_dflash_draft: true },
    { ...model, id: 'loaded', is_loading: true },
    { ...model, id: 'pinned', pinned: true },
  ];

  replies.set('/models', [{ models }]);
  replies.set('/hf/models', [{ models: [disk, ...models.slice(1).map(({ id }) => ({ ...disk, name: id, repo_id: null }))] }]);
  replies.set('/hf/updates', [{ checked: 1, failed: [], updates: { [repository]: { files: 1, size: 512 } } }, 403]);
  replies.set('/hf/recommendations', [{ disk: { free_bytes: 1024 } }]);

  expect(await library({ disk: 'updates' })).toMatchObject({
    value: {
      disk: {
        checked: 1,
        free: 1024,
        models: ['available', 'auxiliary', 'auxiliary', 'resident', 'protected'].map((state) => ({ state })),
        updates: [repository],
      },
    },
  });

  expect(writes).toEqual(['POST /hf/updates {"repo_ids":["studio/demo"]}']);
  expect(await library({ disk: 'updates' })).toHaveProperty('error', 'forbidden');
});

it('protects stored models against stale deletion, concurrent activity and missing verification', async () => {
  const { library, remove, replies, writes } = server();

  replies.set('/models', [403, { models: [model] }]);
  replies.set('/hf/models', [{ models: [disk] }]);
  expect(await library({ disk: 'list' })).toHaveProperty('error', 'forbidden');

  const request = await remove();

  replies.set('/hf/tasks', [{ tasks: [pending] }, { tasks: [] }]);

  expect(await library(request)).toHaveProperty('error', 'busy');

  replies.set('/hf/models', [403, { models: [{ ...disk, size: 20 }] }, { models: [disk] }]);

  expect(await library(request)).toHaveProperty('error', 'forbidden');
  expect(await library(request)).toHaveProperty('error', 'stale');

  replies.set('/models', [{ models: [{ ...model, pinned: true }] }, { models: [model] }]);

  expect(await library(request)).toHaveProperty('error', 'stale');
  expect(writes).toEqual([]);

  replies.set('/hf/models/demo', [403, 500]);

  expect(await library(request)).toHaveProperty('error', 'forbidden');
  expect(await library(request)).toHaveProperty('error', 'unknown');
  replies.set('/hf/models/demo', [{ success: true }]);

  expect(await library(request)).toHaveProperty('error', 'unknown');

  replies.set('/hf/models', [{ models: [disk] }, { models: [] }]);

  expect(await library(request)).toHaveProperty('error', null);

  replies.set('/reload', [500]);

  expect(await library({ rediscover: true })).toHaveProperty('error', 'unknown');
});

import { once } from 'node:events';
import { chmod, mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { deflateSync } from 'node:zlib';

import { afterEach, assert, beforeEach, expect, it, vi } from 'vite-plus/test';

import { activity } from 'omlx/activity/activity.ts';
import { chatVariants } from 'omlx/chat/chat.ts';
import { libraryPage } from 'omlx/library/library.ts';
import { snapshot } from 'omlx/models/models.ts';
import { policy } from 'omlx/policy/policy.ts';
import { serverList } from 'omlx/servers/servers.ts';
import { usage } from 'omlx/usage/usage.ts';
import { fakeOmlx } from 'tests/fixtures/fake-omlx/fake-omlx.ts';

import { createService } from './service.ts';

import type { FakeServer } from 'tests/fixtures/fake-omlx/fake-omlx.types.ts';
import type { Server } from 'node:http';

let upstream: FakeServer;
let service: Server;
let directory: string;
let url: string;
let revision: number;

async function configure(options: Record<string, unknown> = {}) {
  const connection = { allowHttp: true, apiKey: 'test-credential', origin: upstream.origin, ...options };

  await writeFile(join(directory, 'connection.json'), JSON.stringify(connection), { mode: 0o600 });
}

function request(path: string, body?: unknown) {
  const scoped = ['/activity', '/chat', '/commands', '/library', '/policy', '/probe', '/snapshot', '/usage/today'];
  const prefix = scoped.includes(path) ? `/servers/1/${revision}` : '';

  return fetch(url + prefix + path, {
    headers: { authorization: 'Bearer service-token' },
    ...(body !== undefined && { body: JSON.stringify(body), method: 'POST' }),
  });
}

async function json(path: string, body?: unknown): Promise<unknown> {
  const response = await request(path, body);

  return response.json();
}

async function inspect() {
  const response = await request('/snapshot');
  const text = await response.text();

  expect(text).not.toContain('test-credential');
  expect(text).not.toContain('/private/models');

  return snapshot.parse(JSON.parse(text));
}

async function startService() {
  service = createService('service-token', directory);
  service.listen(0, '127.0.0.1');
  await once(service, 'listening');

  const address = service.address();

  if (!address || typeof address === 'string') {
    throw new Error('Expected a TCP port.');
  }

  url = `http://127.0.0.1:${address.port}`;
}

async function restart() {
  const closed = once(service, 'close');

  service.close();
  await closed;
  await startService();
}

beforeEach(async () => {
  revision = 1;
  directory = await mkdtemp(join(tmpdir(), 'omlx-'));
  upstream = await fakeOmlx();
  await startService();
  await configure();
});

afterEach(async () => {
  vi.restoreAllMocks();

  for (const server of [service, upstream.server]) {
    server.close();
    server.closeAllConnections();
  }

  await rm(directory, { force: true, recursive: true });
});

it('removes only a reviewed, idle disk target and refreshes the local inventory', async () => {
  expect(await request('/library', { path: '/admin/api/reload' })).toHaveProperty('status', 400);
  expect(await request('/servers/1/2/library', { tasks: true })).toHaveProperty('status', 409);
  expect(await json('/library', { tasks: true })).toEqual({ tasks: [] });

  upstream.state.adminDenied = true;
  expect(await json('/library', { tasks: true })).toEqual({ error: 'forbidden' });
  upstream.state.adminDenied = false;

  const body = await json('/library', { disk: 'list' });

  expect(JSON.stringify(body)).not.toContain('/private');

  const page = libraryPage.parse(body);

  assert('disk' in page);

  const model = page.disk.models.find((entry) => entry.id === 'beta');

  assert.isDefined(model);

  const remove = { id: model.id, revision: model.revision };

  upstream.state.benchmark = true;

  expect(await json('/library', { remove })).toEqual({ error: 'busy' });
  expect(upstream.state.writes).toEqual([]);

  upstream.state.benchmark = false;

  expect(await request('/library', { remove })).toHaveProperty('status', 200);
  expect(await json('/library', { remove })).toEqual({ error: 'stale' });
  expect(await request('/library', { rediscover: true })).toHaveProperty('status', 200);
  expect(upstream.state.writes).toEqual(['/admin/api/hf/models/beta', '/admin/api/reload']);

  const view = await inspect();

  expect(view.models.map((item) => item.id)).not.toContain('beta');
});

it('reconciles a completed transfer once and retries only the failed inventory read', async () => {
  const original = globalThis.fetch;

  const task = {
    downloaded_size: 256,
    progress: 100,
    repo_id: 'studio/demo',
    speed_bps: 0,
    status: 'completed',
    task_id: 'first',
    total_size: 256,
  };

  const tasks = [task];

  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => (
    String(input) === `${upstream.origin}/admin/api/hf/tasks`
      ? Promise.resolve(Response.json({ tasks }))
      : original(input, init)
  ));

  const inspections = () => fetch.mock.calls.filter(([input]) => String(input) === `${upstream.origin}/health`).length;

  upstream.state.loading = true;

  expect(await json('/library', { tasks: true })).toEqual({ error: 'unknown' });

  upstream.state.loading = false;
  upstream.state.malformed = true;

  expect(await json('/library', { tasks: true })).toEqual({ error: 'unknown' });

  upstream.state.malformed = false;

  expect(await json('/library', { tasks: true })).toMatchObject({ tasks: [{ status: 'completed' }] });

  tasks.push({ ...task, status: 'downloading', task_id: 'second' });

  expect(await request('/library', { tasks: true })).toHaveProperty('ok', true);
  expect(inspections()).toBe(3);

  tasks[1] = { ...task, task_id: 'second' };

  expect(await request('/library', { tasks: true })).toHaveProperty('ok', true);
  expect(inspections()).toBe(4);
  expect(upstream.state.writes).toEqual([]);
});

it('drops library replies when the connection changes during a read', async () => {
  const original = fetch;

  const started = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const result = await original(input, init);

    if (String(input) === `${upstream.origin}/admin/api/hf/tasks`) {
      started.resolve();
      await resume.promise;
    }

    return result;
  });

  const pending = request('/library', { tasks: true });

  try {
    await started.promise;
    expect(await request('/servers/remove', { id: 1, revision })).toHaveProperty('ok', true);
  } finally {
    resume.resolve();
  }

  expect(await pending).toHaveProperty('status', 409);
});

it('rejects oversized, malformed and invalid edits without writing configuration', async () => {
  const input = { allowHttp: true, name: 'New', origin: 'https://another.test' };

  for (const apiKey of ['two words', 'bad\nkey', 'π']) {
    expect(await json('/servers/save', { ...input, apiKey })).toEqual({ error: 'invalid-server' });
  }

  for (const body of ['{', ' '.repeat(16_385)]) {
    const response = await fetch(`${url}/servers/save`, {
      body,
      headers: { authorization: 'Bearer service-token' },
      method: 'POST',
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'invalid-server' });
  }

  upstream.state.deny = 403;
  expect(await json('/activity')).toEqual({ error: 'forbidden' });
});

it('reports local corruption without exposing database details or credentials', async () => {
  await request('/servers');

  const db = new DatabaseSync(join(directory, 'omlx.sqlite'));

  db.exec('UPDATE servers SET origin = \'file:///private\'');
  db.close();

  expect(await json('/snapshot')).toEqual({ error: 'storage' });
  expect(await json('/commands', {})).toEqual({ error: 'unknown' });
});

it('applies only reviewed server settings and keeps the canonical chat entry after an alias change', async () => {
  const { state } = upstream;

  const before = policy.parse(await json('/policy', { id: 'beta' }));
  const after = { ...before, alias: 'vision', defaultModel: 'beta', ttl: 90 };

  expect(before).toEqual({ alias: null, defaultModel: 'alpha', id: 'beta', loaded: false, pinned: false, ttl: null });
  state.lost = true;
  expect(await json('/policy', { after, before })).toEqual(after);
  expect(state.writes).toEqual(['/admin/api/models/beta/settings']);

  const view = await inspect();

  expect(view.models).toContainEqual(expect.objectContaining({ chat: true, id: 'beta', loaded: false }));
  expect(await json('/policy', { after, before })).toEqual({ error: 'stale' });
  state.lost = false;

  const reset = { ...before, defaultModel: null };

  expect(await json('/policy', { after: reset, before: after })).toEqual(reset);
  expect(state.writes).toHaveLength(2);
  expect(state.chats).toEqual([]);
});

it('verifies generation, detects stale limits and restores inherited values without unloading or probing', async () => {
  const { state } = upstream;
  const [item] = state.models;

  assert.isDefined(item);
  item.model_context_length = 65_536;

  const initial = await inspect();

  expect(initial.models[0]?.context).toBe(32_768);

  const before = policy.parse(await json('/policy', { id: item.id }));

  const generation = {
    context: 16_384,
    max_tokens: 2048,
    min_p: 0.05,
    presence_penalty: -0.1,
    repetition_penalty: 1.1,
    temperature: 0,
    top_k: 40,
    top_p: 1,
  };

  const after = { ...before, generation };

  expect(before.nativeContext).toBe(65_536);

  state.lost = true;

  expect(await json('/policy', { after, before })).toEqual(after);
  expect(await json('/policy', { after, before })).toEqual({ error: 'stale' });

  expect(await request('/chat', {
    id: item.id,
    parameters: { context: 32_768 },
    revision: 0,
    visible: true,
  })).toHaveProperty('status', 409);

  const view = await inspect();

  expect(view.models[0]).toMatchObject({ context: 16_384, loaded: true, output: 2048 });

  state.lost = false;

  expect(await json('/policy', { after: before, before: after })).toEqual(before);
  expect(state.writes).toEqual(['/admin/api/models/alpha/settings', '/admin/api/models/alpha/settings']);
  expect(state.chats).toEqual([]);
});

it('previews recipes without writing and rechecks the reviewed change, activity and version before one POST', async () => {
  const { state } = upstream;
  const id = 'alpha';
  const before = policy.parse(await json('/policy', { id }));
  const generation = { max_tokens: 1024, temperature: 0 };
  const source = { recipe: `omlx-recipe:1:${deflateSync(JSON.stringify(generation)).toString('base64url')}` };
  const preview = { id, original: before, source };
  const after = policy.parse(await json('/policy', preview));
  const change = { after, before, source };

  expect(after).toEqual({ ...before, generation });
  expect(await json('/policy', { ...preview, id: 'beta' })).toEqual({ error: 'rejected' });
  expect(await json('/policy', { ...preview, source: { recipe: 'invalid' } })).toEqual({ error: 'invalid-recipe' });
  expect(await json('/policy', { ...change, after: before })).toEqual({ error: 'stale' });

  state.version = '0.8.7';

  expect(await json('/policy', change)).toEqual({ error: 'unsafe-replacement' });

  state.version = '0.8.8';
  state.benchmark = true;

  expect(await json('/policy', change)).toEqual({ error: 'busy' });

  state.benchmark = false;

  expect(state.writes).toEqual([]);

  state.lost = true;

  expect(await json('/policy', change)).toEqual(after);
  expect(await json('/policy', change)).toEqual({ error: 'stale' });
  expect(state.writes).toEqual(['/admin/api/models/alpha/settings/recipe']);

  const view = await inspect();

  expect(view.models[0]).toMatchObject({ loaded: true, output: 1024 });
  expect(state.chats).toEqual([]);
});

it('reports an uncertain recipe result when the server retains a different value', async () => {
  const { state } = upstream;

  state.metadata = { temperature: 0.4 };

  const before = policy.parse(await json('/policy', { id: 'alpha' }));
  const generation = { temperature: 0.8 };
  const source = { recipe: `omlx-recipe:1:${deflateSync(JSON.stringify(generation)).toString('base64url')}` };
  const after = { ...before, generation };

  expect(await json('/policy', { after, before, source })).toEqual({ error: 'unknown' });
  expect(state.writes).toHaveLength(1);
});

it('checks recommendations again before resetting the model and verifies identity changes', async () => {
  const { state } = upstream;
  const [item] = state.models;

  assert.isDefined(item);
  item.model_alias = 'studio';
  item.pinned = true;
  item.ttl_seconds = 60;

  const id = item.id;
  const before = policy.parse(await json('/policy', { id }));
  const preview = { id, original: before, source: 'reset' };
  const after = policy.parse(await json('/policy', preview));
  const change = { after, before, source: 'reset' };

  expect(after).toEqual({
    ...before,
    alias: null,
    defaultModel: null,
    generation: { temperature: 0.7 },
    pinned: false,
    ttl: null,
  });

  state.recommendations.temperature = 0.2;

  expect(await json('/policy', change)).toEqual({ error: 'stale' });

  state.recommendations.temperature = 0.7;
  state.adminDenied = true;

  expect(await json('/policy', preview)).toEqual({ error: 'forbidden' });

  state.adminDenied = false;
  state.metadata = { description: 'private' };

  expect(await json('/policy', change)).toEqual({ error: 'unsafe-replacement' });

  state.metadata = { dflash_enabled: true };

  expect(await json('/policy', preview)).toEqual({ error: 'unsafe-replacement' });

  state.metadata = { dflash_enabled: false, turboquant_kv_scheme: 'turboquant' };

  expect(state.writes).toEqual([]);

  state.denyWrites = true;

  expect(await json('/policy', change)).toEqual({ error: 'forbidden' });

  state.denyWrites = false;

  expect(await json('/policy', change)).toEqual(after);
  expect(state.writes).toEqual(['/admin/api/models/alpha/settings/reset', '/admin/api/models/alpha/settings/reset']);
  expect(await json('/policy', { ...preview, original: after })).toEqual({ error: 'unchanged' });
  expect(state.chats).toEqual([]);
});

it('preserves a runtime fallback default that oMLX did not persist', async () => {
  const { state } = upstream;

  state.metadata = { is_default: false };

  const id = 'alpha';
  const before = policy.parse(await json('/policy', { id }));
  const after = policy.parse(await json('/policy', { id, original: before, source: 'reset' }));

  expect(after.defaultModel).toBe(id);
  expect(await json('/policy', { after, before, source: 'reset' })).toEqual(after);
  expect(state.writes).toEqual(['/admin/api/models/alpha/settings/reset']);
});

it('checks reasoning support again and verifies tool and reasoning defaults without replaying a lost reply', async () => {
  const { state } = upstream;
  const [item] = state.models;

  assert.isDefined(item);
  item.thinking_default = false;
  item.preserve_thinking_default = true;

  const before = policy.parse(await json('/policy', { id: item.id }));
  const reasoning = { budget: 1536, cache: false, enabled: true, history: true, limited: true, tools: 4096 };
  const after = { ...before, reasoning };

  expect(before).toMatchObject({ canPreserve: true, thinkingDefault: false });

  item.preserve_thinking_default = false;

  expect(await json('/policy', { after, before })).toEqual({ error: 'stale' });
  expect(state.writes).toEqual([]);

  item.preserve_thinking_default = true;
  state.lost = true;

  expect(await json('/policy', { after, before })).toEqual(after);
  expect(await json('/policy', { after, before })).toEqual({ error: 'stale' });

  state.lost = false;

  const profiles = policy.parse(await json('/policy', { id: item.id, profiles: true }));

  expect(profiles.library?.restricted).toBe(true);
  expect(await json('/policy', { after: before, before: after })).toEqual(before);
  expect(state.writes).toEqual(['/admin/api/models/alpha/settings', '/admin/api/models/alpha/settings']);
  expect(item.loaded).toBe(true);
  expect(state.chats).toEqual([]);
});

it('accepts profile deselection only after reading back the reviewed override', async () => {
  const id = 'alpha';
  const catalog = policy.parse(await json('/policy', { id, profiles: true }));

  assert.isDefined(catalog.library);

  const edit = { action: 'apply', name: 'code', revision: catalog.library.revision, scope: 'profile' };

  expect(await json('/policy', { edit, id })).toMatchObject({ active: 'code' });

  const before = policy.parse(await json('/policy', { id }));
  const after = { ...before, generation: { temperature: 0.5 } };

  expect(before.generation?.temperature).toBe(0);
  expect(await json('/policy', { after, before })).toEqual({ ...after, active: undefined });
});

async function prepareAcceleration() {
  const { state } = upstream;
  const [target, , helper] = state.models;

  assert.isDefined(target);
  assert.isDefined(helper);
  target.dflash_compatible = true;
  helper.is_dflash_draft = true;
  helper.model_path = '/private/hidden';

  const before = policy.parse(await json('/policy', { id: target.id }));

  assert.isDefined(before.acceleration);
  expect(before.acceleration.choices).toEqual(['hidden']);
  expect(JSON.stringify(before)).not.toContain('/private');

  const tuning = { ...before.acceleration.tuning, draft: helper.id, enabled: true, verify: 'adaptive' } as const;

  return { before, helper, state, target, tuning };
}

it('resolves a hidden draft again, checks activity, and reconciles a lost unload response without replay', async () => {
  const { before, helper, state, tuning } = await prepareAcceleration();

  const change = { before, tuning };

  expect(await json('/policy', { before, tuning: { ...tuning, draft: '/private/other' } })).toEqual({ error: 'rejected' });
  expect(await json('/policy', { before, tuning: { ...tuning, draft: 'beta' } })).toEqual({ error: 'rejected' });

  helper.model_path = '/private/moved';

  expect(await json('/policy', change)).toEqual({ error: 'stale' });

  helper.model_path = '/private/hidden';
  state.waiting = 1;

  expect(await json('/policy', change)).toEqual({ error: 'busy' });

  state.waiting = 0;
  state.benchmark = true;

  expect(await json('/policy', change)).toEqual({ error: 'busy' });

  state.benchmark = false;
  state.denyWrites = true;

  expect(await json('/policy', change)).toEqual({ error: 'forbidden' });

  state.denyWrites = false;
  state.lost = true;

  const result = policy.parse(await json('/policy', change));

  expect(result.loaded).toBe(false);
  expect(result.acceleration?.tuning).toEqual(tuning);
  expect(JSON.stringify(result)).not.toContain('/private');
  expect(await json('/policy', change)).toEqual({ error: 'stale' });
  expect(state.writes).toEqual(['/admin/api/models/alpha/settings', '/admin/api/models/alpha/settings']);
  expect(state.chats).toEqual([]);

  state.lost = false;

  const reset = { ...tuning, draft: null, enabled: false, verify: null };

  expect(await json('/policy', { before: result, tuning: reset })).toMatchObject({
    acceleration: { tuning: reset },
    loaded: false,
  });
});

it('requires a completed reload and checks draft failures on pinned engines', async () => {
  const { state, target, tuning } = await prepareAcceleration();

  target.pinned = true;

  const before = policy.parse(await json('/policy', { id: target.id }));
  const saved = policy.parse(await json('/policy', { before, tuning }));

  expect(saved.loaded).toBe(true);
  expect(saved.acceleration?.tuning).toEqual(tuning);

  state.deferred = true;

  expect(await json('/policy', { before: saved, tuning: { ...tuning, quant: 8 } })).toEqual({ error: 'unknown' });

  state.deferred = false;

  const current = policy.parse(await json('/policy', { id: target.id }));

  state.lost = true;
  expect(await json('/policy', { before: current, tuning })).toEqual({ error: 'unknown' });
  expect(state.writes).toHaveLength(3);

  state.lost = false;
  target.drafter_error = 'Failed to load /private/hidden';

  const failed = policy.parse(await json('/policy', { id: target.id }));

  expect(failed.acceleration?.failed).toBe(true);
  expect(JSON.stringify(failed)).not.toContain('/private');
  expect(await json('/policy', { before: failed, tuning: { ...tuning, quant: 8 } })).toEqual({ error: 'unknown' });
});

it('rechecks the snapshot revision and verifies a generation profile without loading or probing', async () => {
  const { state } = upstream;
  const input = { id: 'alpha', profiles: true };
  const before = policy.parse(await json('/policy', input));

  assert.isDefined(before.library);
  expect(before.library.restricted).toBe(false);
  expect(before.library.profile).toMatchObject([{ name: 'code', settings: { temperature: 0 } }]);

  const edit = { action: 'apply', name: 'code', revision: before.library.revision, scope: 'profile' };
  const change = { edit, id: 'alpha' };

  state.active = 1;
  expect(await json('/policy', change)).toEqual({ error: 'busy' });
  state.active = 0;

  expect(await json('/policy', change)).toMatchObject({
    active: 'code',
    library: { sampling: { temperature: 0 } },
    loaded: true,
  });

  expect(await json('/policy', change)).toEqual({ error: 'stale' });
  expect(await json('/policy', { ...input, id: 'beta' })).toEqual({ error: 'rejected' });
  expect(state.writes).toEqual(['/admin/api/models/alpha/profiles/code/apply']);
  expect(state.chats).toEqual([]);
});

it('refuses a model that has disappeared from the public catalog before the write', async () => {
  const before = policy.parse(await json('/policy', { id: 'alpha' }));
  const original = fetch;

  vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => String(input) === `${upstream.origin}/v1/models`
    ? Promise.resolve(Response.json({ data: [] }))
    : original(input, init));

  expect(await json('/policy', { after: { ...before, pinned: true }, before })).toEqual({ error: 'stale' });
  expect(upstream.state.writes).toEqual([]);
});

it('hides and restores an alias without losing the local preferences or republishing an outdated inventory', async () => {
  const { state } = upstream;
  const id = 'beta';
  const model = state.models[1];

  assert.isDefined(model);
  model.model_alias = 'vision';
  model.loaded = true;

  await inspect();

  const edit = { id, parameters: { temperature: 0 }, revision: 0, visible: false };
  const saved = await json('/chat', edit);
  const before = policy.parse(await json('/policy', { id }));
  const change = { after: { ...before, hidden: true }, before };
  const original = fetch;
  const started = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();

  let shouldHold = true;

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const result = await original(input, init);

    if (shouldHold && String(input) === `${upstream.origin}/v1/models/status`) {
      shouldHold = false;
      started.resolve();
      await resume.promise;
    }

    return result;
  });

  const pending = request('/snapshot');

  try {
    await started.promise;
    state.lost = true;
    expect(await json('/policy', change)).toEqual(change.after);
  } finally {
    resume.resolve();
  }

  expect(await pending).toHaveProperty('status', 409);
  expect(await json('/policy', change)).toEqual({ error: 'stale' });
  expect(await request('/chat', { ...edit, revision: 1 })).toHaveProperty('status', 409);

  const hidden = await inspect();

  expect(hidden.models.find((item) => item.id === id)).toMatchObject({
    actionable: false,
    chat: false,
    hidden: 'restorable',
    loaded: true,
  });

  state.lost = false;
  expect(await json('/policy', { after: before, before: change.after })).toEqual(before);

  const restored = await inspect();

  expect(restored.models.find((item) => item.id === id)).toMatchObject({ chat: true, loaded: true, settings: saved });
  expect(state.writes).toEqual(['/admin/api/models/beta/settings', '/admin/api/models/beta/settings']);
  expect(state.chats).toEqual([]);
});

it('reports an uncertain hide if inventory verification fails without repeating the write', async () => {
  const before = policy.parse(await json('/policy', { id: 'beta' }));
  const original = fetch;

  vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
    return String(input) === `${upstream.origin}/health` && upstream.state.writes.length > 0 ? Promise.resolve(Response.json({}, { status: 500 })) : original(input, init);
  });

  expect(await json('/policy', { after: { ...before, hidden: true }, before })).toEqual({ error: 'unknown' });
  expect(await json('/policy', { id: 'beta' })).toMatchObject({ hidden: true });
  expect(upstream.state.writes).toEqual(['/admin/api/models/beta/settings']);
});

it('refuses to restore helpers or write profiles while a model is hidden', async () => {
  const { state } = upstream;
  const item = state.models[2];
  const id = 'hidden';
  const before = policy.parse(await json('/policy', { id }));

  assert.isDefined(item);
  expect(before.hidden).toBe(true);
  expect(await json('/policy', { id, profiles: true })).toEqual({ error: 'stale' });
  item.is_helper = true;
  expect(await json('/policy', { after: { ...before, hidden: undefined }, before })).toEqual({ error: 'stale' });

  const view = await inspect();

  expect(view.models.find((entry) => entry.id === id)?.hidden).toBe('restricted');
  expect(state.writes).toEqual([]);
});

it('blocks invalid, unauthorized, obsolete or busy model edits before any PUT', async () => {
  const { state } = upstream;

  const before = policy.parse(await json('/policy', { id: 'alpha' }));
  const change = { after: { ...before, pinned: true }, before };

  expect(await json('/policy', { id: '../unsafe' })).toEqual({ error: 'rejected' });
  expect(await json('/policy', { id: 'hidden' })).toMatchObject({ hidden: true });
  expect(await json('/policy', { id: 'embed' })).toEqual({ error: 'stale' });
  expect(await json('/policy', { id: 'missing' })).toEqual({ error: 'stale' });

  state.adminDenied = true;

  expect(await json('/policy', change)).toEqual({ error: 'forbidden' });

  state.adminDenied = false;
  state.loading = true;

  expect(await json('/policy', change)).toEqual({ error: 'loading' });

  state.loading = false;
  state.malformed = true;

  expect(await json('/policy', change)).toEqual({ error: 'invalid-data' });

  state.malformed = false;
  state.benchmark = true;

  expect(await json('/policy', change)).toEqual({ error: 'busy' });

  state.benchmark = false;
  state.waiting = 1;

  expect(await json('/policy', change)).toEqual({ error: 'busy' });

  state.waiting = 0;

  const [first, second] = state.models;

  assert.isDefined(first);
  assert.isDefined(second);

  second.is_loading = true;

  expect(await json('/policy', change)).toEqual({ error: 'busy' });

  first.is_loading = true;

  expect(await json('/policy', change)).toEqual({ error: 'busy' });
  expect(state.writes).toEqual([]);
});

it('serializes server edits with model operations and reports rejection or unverifiable residency', async () => {
  const { state } = upstream;

  const before = policy.parse(await json('/policy', { id: 'alpha' }));
  const change = { after: { ...before, pinned: true }, before };
  const gate = Promise.withResolvers<void>();

  state.denyWrites = true;

  expect(await json('/policy', change)).toEqual({ error: 'forbidden' });

  state.denyWrites = false;
  state.block = gate.promise;

  const pending = json('/policy', change);

  try {
    await vi.waitUntil(() => state.writes.length === 2);

    expect(await json('/policy', change)).toEqual({ error: 'busy' });
    expect(await json('/commands', { action: 'load', id: 'beta', origin: upstream.origin })).toEqual({ error: 'busy' });
    expect(await json('/servers/remove', { id: 1, revision })).toEqual({ error: 'busy' });

    const [first] = state.models;

    assert.isDefined(first);
    first.loaded = false;
  } finally {
    gate.resolve();
  }

  expect(await pending).toEqual({ error: 'unknown' });
  expect(state.writes).toHaveLength(2);
  expect(await json('/policy', { id: 'alpha' })).toMatchObject({ loaded: false, pinned: true });
});

it.each(['/activity', '/snapshot', '/snapshot during load', '/usage/today', '/policy', '/policy during load'])(
  'discards obsolete reads of %s',
  async (scenario) => {
    const original = fetch;
    const started = Promise.withResolvers<void>();
    const resume = Promise.withResolvers<void>();
    const path = scenario.replace(' during load', '');

    const endpoint = path === '/policy'
      ? '/admin/api/models'
      : (path === '/usage/today' ? '/admin/api/usage?range=today&include_details=true' : '/api/status');

    let isFirst = true;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const response = await original(input, init);

      if (isFirst && String(input) === upstream.origin + endpoint) {
        isFirst = false;
        started.resolve();
        await resume.promise;
      }

      return response;
    });

    const slow = request(path, path === '/policy' ? { id: 'alpha' } : undefined);

    await started.promise;

    try {
      if (scenario.endsWith('load')) {
        await request('/commands', { action: 'load', id: 'beta', origin: upstream.origin });

        await vi.waitUntil(async () => {
          const view = await inspect();

          return view.job?.status === 'done';
        });
      } else {
        await request('/servers/remove', { id: 1, revision });
      }
    } finally {
      resume.resolve();
    }

    expect(await slow).toHaveProperty('status', 409);
  },
);

it('authenticates even readiness and rejects arbitrary paths and methods', async () => {
  expect(await fetch(`${url}/health`)).toHaveProperty('status', 401);
  expect(await request('/health')).toHaveProperty('status', 200);
  expect(await request('/admin')).toHaveProperty('status', 404);
  expect(await request('/commands')).toHaveProperty('status', 405);
  expect(await request('/commands', { url: 'file:///tmp' })).toHaveProperty('status', 400);
});

it('keeps local readiness independent of file permissions, HTTP consent and upstream startup', async () => {
  await configure({ allowHttp: false });
  expect(await json('/snapshot')).toEqual({ error: 'configuration' });

  await configure();
  await chmod(join(directory, 'connection.json'), 0o644);

  expect(await json('/snapshot')).toEqual({ error: 'configuration' });
  expect(await request('/health')).toHaveProperty('ok', true);

  await chmod(join(directory, 'connection.json'), 0o600);

  upstream.state.loading = true;

  expect(await json('/snapshot')).toEqual({ error: 'loading' });
});

it('accepts an empty active_models.models list when the server has no resident models', async () => {
  for (const model of upstream.state.models) {
    model.loaded = false;
  }

  const data = activity.parse(await json('/activity'));

  expect(data).toMatchObject({ active: 0, detailError: null, loaded: [], models: [] });
});

it('isolates calendar history from live access and rejects arbitrary ranges', async () => {
  const data = await json('/usage/today');
  const history = usage.parse(data);

  expect(JSON.stringify(data)).not.toContain('test-credential');
  expect(history).toMatchObject({ cache: 75, input: 400, models: [{ id: 'alpha', output: 240 }], requests: 3 });
  expect(history.buckets).toHaveLength(24);
  expect(history.buckets[12]).toEqual({ label: '12:00', output: 240, requests: 3 });
  expect(history.buckets[11]).toEqual({ label: '11:00', output: 0, requests: 0 });
  expect(await request('/usage/today', {})).toHaveProperty('status', 405);
  expect(await request('/servers/1/1/usage/today?model=a')).toHaveProperty('status', 404);

  upstream.state.adminDenied = true;

  expect(await json('/usage/today')).toEqual({ error: 'forbidden' });
  expect(await request('/activity')).toHaveProperty('ok', true);
});

it('reports live per-model totals without forwarding private request metadata', async () => {
  upstream.state.active = 2;
  upstream.state.waiting = 1;

  const response = await request('/activity');
  const text = await response.text();

  expect(text).not.toContain('private-request');
  expect(text).not.toContain('test-credential');

  expect(activity.parse(JSON.parse(text))).toMatchObject({
    active: 2,
    average: 45.8,
    cache: 76,
    detailError: null,
    loaded: ['alpha'],
    models: [{ active: 2, elapsed: null, generated: 1168, generating: 2, id: 'alpha', prompt: 4096, speed: 97.2 }],
    prefill: 862,
    waiting: 1,
  });

  expect(await request('/servers/1/2/activity')).toHaveProperty('status', 409);
  expect(await request('/activity', {})).toHaveProperty('status', 405);
});

it('retains the server averages when admin reads are denied and backs off until a new revision', async () => {
  upstream.state.adminDenied = true;

  for (let index = 0; index < 2; index++) {
    const data = activity.parse(await json('/activity'));

    expect(data).toMatchObject({ average: 45.8, models: [] });
    expect(data.detailError).toMatch(/^(unauthorized|forbidden)$/);
  }

  expect(upstream.state.activityReads).toBe(1);
  upstream.state.adminDenied = false;

  await request('/servers/save', {
    allowHttp: true,
    name: 'Edited',
    origin: upstream.origin,
    target: {
      id: 1,
      revision,
    },
  });

  revision++;

  expect(activity.parse(await json('/activity')).detailError).toBeNull();
  expect(upstream.state.activityReads).toBe(2);
});

it('only proposes visible chat models and keeps residency independent from provider selection', async () => {
  const beta = upstream.state.models.find((model) => model.id === 'beta');

  assert.isDefined(beta);
  beta.model_type = 'llm';

  const view = await inspect();

  expect(view.models).toHaveLength(5);

  expect(view.models.filter((model) => model.chat)).toMatchObject([
    { id: 'alpha', images: true, loaded: true },
    { id: 'beta', images: false, loaded: false },
  ]);
});

it('respects the smaller advertised context and reports native capacity and output separately', async () => {
  const [first, second] = upstream.state.models;

  assert.isDefined(first);
  assert.isDefined(second);
  first.max_context_window = 16_384;
  first.model_context_length = 1_048_576;
  first.max_tokens = 4096;
  second.max_context_window = 65_536;

  const view = await inspect();

  expect(view.models[0]).toMatchObject({ context: 16_384, nativeContext: 1_048_576, output: 4096 });
  expect(view.models[1]?.context).toBe(32_768);

  expect(await request('/chat', {
    id: 'alpha',
    parameters: { context: 32_768 },
    revision: 0,
    visible: true,
  })).toHaveProperty('status', 409);
});

it('saves only eligible model overrides and keeps them across restarts, edits and catalog refreshes', async () => {
  const parameters = {
    context: 8192,
    frequency_penalty: -1,
    max_tokens: 512,
    min_p: 0,
    ngram_window: 32,
    no_repeat_ngram_size: 3,
    presence_penalty: 1,
    reasoning_effort: 'low',
    repetition_context_size: 128,
    repetition_penalty: 1.2,
    seed: 0,
    stop: ['end'],
    temperature: 0,
    thinking_budget: 128,
    top_k: 12,
    top_p: 0.9,
    xtc_probability: 0.1,
    xtc_threshold: 0.2,
  };

  const input = { id: 'beta', parameters, revision: 0, visible: false };

  expect(await request('/chat', input)).toHaveProperty('status', 409);
  await inspect();

  for (const invalid of [
    { tools: true },
    { parameters: { model: 'alpha' } },
    { parameters: { context: 0 } },
    { parameters: { context: 1.5 } },
    { parameters: { temperature: 3 } },
    { parameters: { top_k: 0.5 } },
    { parameters: { stop: [''] } },
    { parameters: { stop: ['a\nb'] } },
  ]) {
    expect(await request('/chat', { ...input, ...invalid })).toHaveProperty('status', 400);
  }

  for (const invalid of [
    { id: 'hidden' },
    { parameters: { reasoning_effort: 'unknown' } },
    { parameters: { context: 32_769 } },
    { parameters: { context: 4096, max_tokens: 4097 } },
    { parameters: { context: 4096, thinking_budget: 4097 } },
    { parameters: { context: 4096, repetition_context_size: 4097 } },
    { parameters: { max_tokens: 40_000 } },
    { parameters: { repetition_context_size: 40_000 } },
    { parameters: { thinking_budget: 40_000 } },
  ]) {
    expect(await request('/chat', { ...input, ...invalid })).toHaveProperty('status', 409);
  }

  const saved = { ...input, revision: 1, tools: false };

  expect(await json('/chat', input)).toEqual(saved);
  expect(await request('/chat', input)).toHaveProperty('status', 409);

  const before = await inspect();

  expect(before.models[0]?.settings).toBeUndefined();
  expect(upstream.state.chats).toEqual([]);
  expect(upstream.state.writes).toEqual([]);

  await restart();

  const reopened = await inspect();

  expect(reopened.models[1]?.settings).toEqual(saved);

  const edit = { allowHttp: true, name: 'Renamed', origin: upstream.origin, target: { id: 1, revision } };

  await request('/servers/save', edit);
  revision++;

  const renamed = await inspect();

  expect(renamed.models[1]?.settings).toEqual(saved);

  expect(await json('/chat', { ...input, parameters: {}, revision: 1, visible: true })).toMatchObject({
    parameters: {},
    revision: 2,
    visible: true,
  });
});

it('rejects concurrent writes and discards verification if the model disappears during the test', async () => {
  const input = { id: 'alpha', parameters: {}, revision: 0, visible: true };
  const original = fetch;
  const started = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (resource, init) => {
    if (resource instanceof Request && resource.url.endsWith('/chat/completions')) {
      started.resolve();
      await resume.promise;
    }

    return original(resource, init);
  });

  const probe = request('/probe', input);

  await started.promise;

  try {
    expect(await request('/chat', input)).toHaveProperty('status', 409);

    const command = { action: 'unload', id: 'alpha', origin: upstream.origin };

    expect(await request('/commands', command)).toHaveProperty('status', 409);
    expect(await request('/servers/remove', { id: 1, revision })).toHaveProperty('status', 409);
    expect(await request('/activity')).toHaveProperty('ok', true);

    upstream.state.models.shift();

    await inspect();
  } finally {
    resume.resolve();
  }

  expect(await probe).toHaveProperty('status', 409);
  expect(upstream.state.writes).toEqual([]);
});

it('preserves the last verification and releases the server when a tool test expires', async () => {
  const input = { id: 'alpha', parameters: {}, revision: 0, visible: true };
  const saved = await json('/probe', input);
  const original = fetch;
  const deadline = new AbortController();
  const timeout = AbortSignal.timeout.bind(AbortSignal);

  vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => ms === 17_000 ? deadline.signal : timeout(ms));

  vi.spyOn(globalThis, 'fetch').mockImplementation((resource, init) => {
    if (resource instanceof Request && resource.url.endsWith('/chat/completions')) {
      deadline.abort();
    }

    return original(resource, init);
  });

  expect(await request('/probe', { ...input, revision: 1 })).toHaveProperty('status', 504);

  const view = await inspect();

  expect(view.models[0]?.settings).toEqual(saved);
  expect(upstream.state.chats).toEqual(['alpha', 'alpha']);
  expect(await json('/chat', { ...input, revision: 1 })).toMatchObject({ revision: 2, tools: true });
});

it('only verifies streaming tools on explicit confirmation for a loaded, idle and current model', async () => {
  const input = { id: 'alpha', parameters: { temperature: 1 }, revision: 0, visible: false };
  const alpha = upstream.state.models.find((model) => model.id === 'alpha');

  expect(await request('/probe', { ...input, id: 'beta' })).toHaveProperty('status', 409);

  assert.isDefined(alpha);
  alpha.is_loading = true;
  expect(await request('/probe', input)).toHaveProperty('status', 409);
  alpha.is_loading = false;

  upstream.state.active = 1;

  expect(await request('/probe', input)).toHaveProperty('status', 409);

  upstream.state.active = 0;

  expect(upstream.state.chats).toEqual([]);
  expect(await json('/probe', input)).toEqual({ ...input, parameters: {}, revision: 1, tools: true, visible: true });
  expect(await request('/probe', input)).toHaveProperty('status', 409);
  expect(upstream.state.chats).toEqual(['alpha', 'alpha']);
  expect(await json('/chat', { ...input, revision: 1 })).toEqual({ ...input, revision: 2, tools: true });
  expect(await json('/probe', { ...input, parameters: {}, revision: 2 })).toEqual({ ...input, revision: 3, tools: true });
  expect(upstream.state.writes).toEqual([]);

  upstream.state.loading = true;

  expect(await request('/probe', input)).toHaveProperty('status', 502);
});

it('offers only the reasoning controls advertised for each model', async () => {
  const [alpha, beta] = upstream.state.models;

  if (!alpha || !beta) {
    throw new Error('Missing test models');
  }

  Object.assign(alpha, { reasoning_levels: ['off', 'on', 'on'] });
  Object.assign(beta, { reasoning_levels: ['invalid#variant'] });

  const view = await inspect();
  const [first, second] = view.models;

  expect(chatVariants(first?.reasoningLevels)).toEqual([
    { body: { chat_template_kwargs: { enable_thinking: false } }, id: 'off' },
    { id: 'auto' },
    { body: { chat_template_kwargs: { enable_thinking: true } }, id: 'on' },
  ]);

  expect(chatVariants(second?.reasoningLevels)).toEqual([]);
});

it('keeps health available without a valid key and refuses redirects and invalid models', async () => {
  await configure({ apiKey: undefined });
  expect(await inspect()).toMatchObject({ inventoryError: 'missing-key', total: 5 });

  const saved = await request('/servers/save', {
    allowHttp: true,
    apiKey: 'test-credential',
    name: 'Mac',
    origin: upstream.origin,
    target: { id: 1, revision },
  });

  expect(saved.ok).toBe(true);

  revision++;
  upstream.state.deny = 401;

  expect(await inspect()).toHaveProperty('inventoryError', 'unauthorized');

  upstream.state.deny = 403;

  expect(await inspect()).toHaveProperty('inventoryError', 'forbidden');

  upstream.state.deny = 0;
  upstream.state.malformed = true;

  expect(await inspect()).toHaveProperty('inventoryError', 'invalid-data');

  upstream.state.malformed = false;
  upstream.state.redirect = true;

  expect(await inspect()).toHaveProperty('inventoryError', 'rejected');
});

it('imports private configuration once, persists edits and never resurrects a removed server', async () => {
  const response = await request('/servers');
  const list = await response.text();

  expect(list).not.toContain('test-credential');

  expect(serverList.parse(JSON.parse(list))).toEqual([
    { hasKey: true, id: 1, name: 'oMLX', origin: upstream.origin, revision },
  ]);

  const { mode } = await stat(join(directory, 'omlx.sqlite'));

  expect(mode & 0o777).toBe(0o600);

  const edit = { allowHttp: true, name: 'Desk', origin: upstream.origin, target: { id: 1, revision } };
  const saved = await request('/servers/save', edit);

  expect(await saved.json()).toMatchObject({ id: 1, servers: [{ hasKey: true, name: 'Desk', revision: 2 }] });
  expect(await request('/servers/remove', edit.target)).toHaveProperty('status', 409);
  expect(await request('/snapshot')).toHaveProperty('status', 409);
  expect(await request('/servers/save', edit)).toHaveProperty('status', 409);

  revision++;

  await configure({ apiKey: 'wrong' });

  await restart();

  expect(await inspect()).toHaveProperty('inventoryError', null);
  expect(await json('/servers/remove', { id: 1, revision })).toEqual({ id: 1, servers: [] });

  await restart();

  expect(await json('/servers')).toEqual([]);
});

it('starts empty, validates consent and never forwards a saved key to a new origin', async () => {
  await rm(join(directory, 'connection.json'));

  expect(await json('/servers')).toEqual([]);

  const input = { allowHttp: true, apiKey: 'test-credential', name: 'Desk', origin: upstream.origin };

  for (const origin of ['file:///test', 'https://a:b@example.test', 'https://example.test/v1', input.origin]) {
    expect(await request('/servers/save', { ...input, allowHttp: false, origin })).toHaveProperty('ok', false);
  }

  const saved = await request('/servers/save', input);

  expect(saved.status).toBe(200);
  expect(await saved.text()).not.toContain(input.apiKey);
  expect(await json('/servers/save', { ...input, origin: `${input.origin}/` })).toEqual({ error: 'duplicate' });

  const edit = { allowHttp: false, name: 'New', origin: 'https://example.test', target: { id: 1, revision } };

  expect(await json('/servers/save', edit)).toEqual({ error: 'replace-key' });
  expect(await inspect()).toHaveProperty('inventoryError', null);

  expect(await json('/servers/save', { ...edit, apiKey: null }))
    .toMatchObject({ servers: [{ hasKey: false, revision: 2 }] });
});

it('isolates concurrent commands and prevents edits or deletion during a pending operation', async () => {
  const second = await fakeOmlx();
  const gate = Promise.withResolvers<void>();

  try {
    const config = { allowHttp: true, apiKey: 'test-credential', name: 'Second', origin: second.origin };

    expect(await request('/servers/save', config)).toHaveProperty('ok', true);

    const input = { action: 'load', id: 'beta', origin: upstream.origin };

    upstream.state.block = gate.promise;

    expect(await request('/commands', input)).toHaveProperty('status', 202);
    expect(await json('/policy', { id: 'alpha' })).toEqual({ error: 'busy' });
    expect(await json('/library', { rediscover: true })).toEqual({ error: 'busy' });
    expect(await request('/probe', { id: 'alpha', parameters: {}, revision: 0, visible: true })).toHaveProperty('status', 409);
    expect(await request('/servers/remove', { id: 1, revision })).toHaveProperty('status', 409);
    expect(await request('/servers/save', { ...config, target: { id: 1, revision } })).toHaveProperty('status', 409);
    expect(await request('/servers/2/1/commands', input)).toHaveProperty('status', 400);
    expect(await request('/servers/2/1/commands', { ...input, origin: second.origin })).toHaveProperty('status', 202);

    await vi.waitFor(async () => {
      const other = snapshot.parse(await json('/servers/2/1/snapshot'));

      expect(other.job?.status).toBe('done');
      expect(other.origin).toBe(second.origin);
    });

    expect(await inspect()).toHaveProperty('job.status', 'pending');
    expect(second.state.writes).toEqual(['/v1/models/beta/load']);

    gate.resolve();

    await vi.waitFor(async () => expect(await inspect()).toHaveProperty('job.status', 'done'));
  } finally {
    gate.resolve();
    second.server.close();
    second.server.closeAllConnections();
  }
});

it('accepts once, reports a pending command across clients and verifies load and unload', async () => {
  const gate = Promise.withResolvers<void>();
  const input = { action: 'load', id: 'beta', origin: upstream.origin };

  upstream.state.block = gate.promise;

  const first = await request('/commands', input);

  expect(first.status).toBe(202);

  expect(await request('/commands', input)).toHaveProperty('status', 409);
  expect(await inspect()).toHaveProperty('job', await first.json());

  gate.resolve();

  await vi.waitFor(async () => expect(await inspect()).toHaveProperty('job.status', 'done'));

  const loaded = await inspect();

  expect(loaded.models.find((m) => m.id === 'beta')?.loaded).toBe(true);

  await request('/commands', { ...input, action: 'unload' });
  await vi.waitFor(async () => expect(await inspect()).toHaveProperty('job.status', 'done'));

  expect(upstream.state.writes).toEqual(['/v1/models/beta/load', '/v1/models/beta/unload']);
});

it.each(['../unsafe', 'hidden', 'alpha', 'unknown'])('refuses a stale or unsafe load of %s', async (id) => {
  await request('/commands', { action: 'load', id, origin: upstream.origin });
  await vi.waitFor(async () => expect(await inspect()).toHaveProperty('job.error', 'stale'));

  expect(upstream.state.writes).toEqual([]);
});

it('blocks changes during active work and never retries a lost reply', async () => {
  const input = { action: 'unload', id: 'alpha', origin: upstream.origin };

  upstream.state.active = 1;

  await request('/commands', input);
  await vi.waitFor(async () => expect(await inspect()).toHaveProperty('job.error', 'busy'));

  upstream.state.active = 0;
  upstream.state.lost = true;

  await request('/commands', input);
  await vi.waitFor(async () => expect(await inspect()).toHaveProperty('job.error', 'unknown'));

  expect(upstream.state.writes).toEqual(['/v1/models/alpha/unload']);
});

it('protects pinned models and keeps reads available after an action denial', async () => {
  const [model] = upstream.state.models;

  if (!model) {
    throw new Error('Missing fixture');
  }

  const input = { action: 'unload', id: model.id, origin: upstream.origin };

  model.pinned = true;

  await request('/commands', input);
  await vi.waitFor(async () => expect(await inspect()).toHaveProperty('job.error', 'busy'));

  expect(upstream.state.writes).toEqual([]);

  model.pinned = false;
  upstream.state.denyWrites = true;

  await request('/commands', input);
  await vi.waitFor(async () => expect(await inspect()).toHaveProperty('job.error', 'forbidden'));

  expect(await inspect()).toHaveProperty('inventoryError', null);
});

import { once } from 'node:events';
import { chmod, mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { afterEach, beforeEach, expect, it, vi } from 'vite-plus/test';

import { activity } from 'omlx/activity/activity.ts';
import { chatVariants } from 'omlx/chat/chat.ts';
import { snapshot } from 'omlx/models/models.ts';
import { serverList } from 'omlx/servers/servers.ts';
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
  const prefix = ['/activity', '/commands', '/snapshot'].includes(path) ? `/servers/1/${revision}` : '';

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

it('rejects oversized, malformed and invalid edits without writing configuration', async () => {
  const input = { allowHttp: true, name: 'New', origin: 'https://another.test' };

  for (const apiKey of ['two words', 'bad\nkey', 'á']) {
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

it.each(['/activity', '/snapshot', '/snapshot during load'])(
  'discards obsolete reads of %s',
  async (scenario) => {
    const original = fetch;
    const started = Promise.withResolvers<void>();
    const resume = Promise.withResolvers<void>();
    const path = scenario === '/activity' ? '/activity' : '/snapshot';

    let isFirst = true;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const response = await original(input, init);

      if (isFirst && String(input) === `${upstream.origin}/api/status`) {
        isFirst = false;
        started.resolve();
        await resume.promise;
      }

      return response;
    });

    const slow = request(path);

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
  const view = await inspect();

  expect(view.models).toHaveLength(5);

  expect(view.models.filter((model) => model.chat)).toMatchObject([
    { id: 'alpha', loaded: true },
    { id: 'beta', loaded: false },
  ]);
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

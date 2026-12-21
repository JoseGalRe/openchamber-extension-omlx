import { chmod, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { expect, it, onTestFinished, vi } from 'vite-plus/test';

import { createClient } from 'omlx/client/client.ts';
import { openServers } from 'openchamber/servers/servers.ts';
import { fakeOmlx } from 'tests/fixtures/fake-omlx/fake-omlx.ts';

import plugin from './provider.ts';

import type { Definition, Hook, Transform } from './provider.types.ts';
import type { ChatCompletionRequest } from 'omlx/api/default/chat/chat.types.ts';

async function setup() {
  const root = await mkdtemp(join(tmpdir(), 'omlx-plugin-'));
  const directory = join(root, 'guest-data', 'omlx');
  const upstream = await fakeOmlx();
  const providers = new Map<string, Definition>();
  const existing = new Set<string>();
  const configured = new Set<string>();

  let invalidate: (() => void) | undefined;
  let transform: Transform;
  let handle: Hook | undefined;
  let stop: (() => void) | undefined;

  await mkdir(directory, { recursive: true });

  vi.stubEnv('OPENCHAMBER_DATA_DIR', root);

  onTestFinished(async () => {
    stop?.();
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllEnvs();
    upstream.server.close();
    upstream.server.closeAllConnections();
    await rm(root, { force: true, recursive: true });
  });

  const replay = vi.fn<() => Promise<void>>(() => {
    providers.clear();

    transform({
      add: (provider) => providers.set(provider.info.id, provider),
      get: (id) => existing.has(id) || providers.get(id),
    });

    return Promise.resolve();
  });

  async function start() {
    stop = await plugin.setup({
      integration: {
        list() {
          return Promise.resolve({ data: Array.from(configured, (id) => ({ id })) });
        },
        transform(edit) {
          invalidate = edit;

          return Promise.resolve();
        },
      },
      provider: {
        reload: replay,
        async transform(edit) {
          transform = edit;
          await replay();
        },
      },
      session: {
        hook(name, handler) {
          expect(name).toBe('http.request');
          handle = handler;

          return Promise.resolve();
        },
      },
    });
  }

  async function chat(origin = upstream.origin, providerID = 'openchamber-omlx', signal = new AbortController().signal) {
    if (!handle) {
      throw new Error('No HTTP hook');
    }

    const body: ChatCompletionRequest = {
      messages: [{ content: 'Hello', role: 'user' }],
      model: 'beta',
      stream: true,
    };

    const event: Parameters<Hook>[0] = {
      model: { id: 'beta', providerID },
      request: new Request(`${origin}/v1/chat/completions`, { body: JSON.stringify(body), method: 'POST', signal }),
    };

    await handle(event);
    expect(event.request.headers.has('authorization')).toBe(false);

    return event.response?.text();
  }

  const connection = { apiKey: 'test-credential', origin: upstream.origin };
  const result = await createClient(connection, AbortSignal.timeout(5000)).inspect();

  if (result.error) {
    throw new Error(result.error);
  }

  return {
    chat,
    configure(ids: string[]) {
      configured.clear();

      for (const id of ids) {
        configured.add(id);
      }

      invalidate?.();
    },
    connection,
    directory,
    existing,
    providers,
    replay,
    start,
    stop: () => stop?.(),
    upstream,
    view: result.value,
  };
}

it('migrates a saved server and authenticates only the selected chat request without publishing its key', async () => {
  const test = await setup();
  const db = new DatabaseSync(join(test.directory, 'omlx.sqlite'));

  db.exec(`CREATE TABLE servers (
    id INTEGER PRIMARY KEY AUTOINCREMENT, revision INTEGER DEFAULT 1, name TEXT, origin TEXT UNIQUE, api_key TEXT
  ) STRICT; PRAGMA user_version = 1`);

  db.prepare('INSERT INTO servers (name, origin, api_key) VALUES (?, ?, ?)')
    .run('Studio', test.connection.origin, test.connection.apiKey);

  db.close();

  const store = await openServers(test.directory);
  const target = { id: 1, revision: 1 };

  try {
    store.publish(target, test.view);
    await test.start();

    const provider = test.providers.get('openchamber-omlx');

    expect(provider?.info).toMatchObject({ name: 'oMLX - Studio', settings: { baseURL: `${test.connection.origin}/v1` } });
    expect(provider?.models.map((model) => model.id)).toEqual(['alpha', 'beta']);
    expect(provider?.models[0]?.limit.context).toBe(32_768);

    expect(provider?.models[0]?.variants).toEqual([
      { id: 'auto' },
      { body: { reasoning_effort: 'low' }, id: 'low' },
      { body: { reasoning_effort: 'high' }, id: 'high' },
      { body: { reasoning_effort: 'max' }, id: 'max' },
    ]);

    expect(provider?.models[1]?.variants).toEqual([
      { body: { chat_template_kwargs: { enable_thinking: false } }, id: 'off' },
      { id: 'auto' },
      { body: { chat_template_kwargs: { enable_thinking: true }, reasoning_effort: 'low' }, id: 'low' },
      { body: { chat_template_kwargs: { enable_thinking: true }, reasoning_effort: 'high' }, id: 'high' },
      { body: { chat_template_kwargs: { enable_thinking: true }, reasoning_effort: 'xhigh' }, id: 'xhigh' },
    ]);

    expect(JSON.stringify(provider)).not.toContain(test.connection.apiKey);
    expect(await test.chat()).toContain('omlx-ok');

    await expect(test.chat('https://other.test')).rejects.toThrow('Unexpected oMLX target');

    expect(await test.chat(test.connection.origin, 'omlx')).toBeUndefined();

    store.remove(target);

    await expect(test.chat()).rejects.toThrow('connection changed');

    expect(test.upstream.state.chats).toEqual(['beta']);
  } finally {
    store.close();
  }
});

it('handles a legacy database, permission changes, recovery and removal', async () => {
  const test = await setup();
  const file = join(test.directory, 'omlx.sqlite');
  const db = new DatabaseSync(file);

  db.exec('PRAGMA user_version = 1');
  db.close();

  await chmod(file, 0o644);
  await expect(test.start()).rejects.toThrow('private');
  await chmod(file, 0o600);

  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

  await test.start();

  expect(test.providers.size).toBe(0);

  await rm(file);

  const store = await openServers(test.directory);

  const models = test.view.models.map(({ actionable, chat, id, loaded, loading, pinned }) => ({
    actionable,
    chat,
    id,
    loaded,
    loading,
    pinned,
  }));

  store.save({ ...test.connection, allowHttp: true, name: 'First' });
  store.publish({ id: 1, revision: 1 }, { ...test.view, models });
  store.close();
  test.configure([]);

  await vi.advanceTimersByTimeAsync(3000);

  expect(test.providers.get('openchamber-omlx')?.models[0]?.limit.context).toBe(8192);

  const warning = vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
  const corrupt = new DatabaseSync(file);

  corrupt.exec('UPDATE servers SET origin = \'file:///private\'');
  corrupt.close();

  test.configure([]);

  await vi.advanceTimersByTimeAsync(3000);

  expect(warning).toHaveBeenCalledOnce();

  await rm(file);
  await expect(test.chat()).rejects.toThrow('Unexpected oMLX target');
  expect(test.upstream.state.chats).toEqual([]);

  await vi.advanceTimersByTimeAsync(3000);

  expect(test.providers.size).toBe(0);

  test.configure([]);
  vi.advanceTimersByTime(3000);
  test.stop();

  await vi.advanceTimersByTimeAsync(0);

  expect(vi.getTimerCount()).toBe(0);
});

it('looks in the default user profile when no data override is supplied', async () => {
  const test = await setup();

  vi.stubEnv('HOME', test.directory);
  vi.stubEnv('USERPROFILE', test.directory);

  expect(homedir()).toBe(test.directory);

  vi.stubEnv('OPENCHAMBER_DATA_DIR', undefined);

  await test.start();

  expect(test.providers.size).toBe(0);
});

it('routes two server IDs independently, respects integration changes and propagates cancellation', async () => {
  const test = await setup();
  const second = await fakeOmlx();
  const store = await openServers(test.directory);

  try {
    for (const [id, origin] of [test.connection.origin, second.origin].entries()) {
      store.save({ ...test.connection, allowHttp: true, name: `Server ${id}`, origin });
      store.publish({ id: id + 1, revision: 1 }, { ...test.view, origin });
    }

    await test.start();
    expect(test.providers.get('openchamber-omlx-2')?.info.name).toBe('oMLX - Server 1');
    test.configure(['openchamber-omlx']);

    const first = await test.chat();

    expect(first).toBeUndefined();
    expect(await test.chat(second.origin, 'openchamber-omlx-2')).toContain('[DONE]');
    expect(test.upstream.state.chats).toEqual([]);
    expect(second.state.chats).toEqual(['beta']);

    test.configure([]);

    await expect(test.chat(test.connection.origin, 'openchamber-omlx', AbortSignal.abort()))
      .rejects
      .toHaveProperty('name', 'AbortError');

    expect(await test.chat()).toContain('omlx-ok');
  } finally {
    store.close();
    second.server.close();
    second.server.closeAllConnections();
  }
});

it('fits saved context to a smaller server window without overwriting the local preference', async () => {
  const test = await setup();
  const store = await openServers(test.directory);
  const target = { id: 1, revision: 1 };
  const parameters = { context: 16_384, max_tokens: 4096, temperature: 0 };

  try {
    store.save({ ...test.connection, allowHttp: true, name: 'Studio' });
    store.publish(target, test.view);
    store.configure(target, { id: 'alpha', parameters, revision: 0, visible: true });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await test.start();

    const model = () => test.providers.get('openchamber-omlx')?.models[0];
    const models = test.view.models.map((item) => ({ ...item, context: 8192 }));

    store.publish(target, { ...test.view, models });
    test.configure([]);

    await vi.advanceTimersByTimeAsync(3000);

    expect(model()?.limit).toEqual({ context: 8192, output: 4096 });
    expect(model()?.body).toEqual({ max_tokens: 4096, temperature: 0 });

    store.publish(target, { ...test.view, models: models.map((item) => ({ ...item, context: 2048 })) });
    test.configure([]);

    await vi.advanceTimersByTimeAsync(3000);

    expect(model()?.limit).toEqual({ context: 2048, output: 512 });
    expect(model()?.body).not.toHaveProperty('max_tokens');

    store.publish(target, test.view);
    test.configure([]);

    await vi.advanceTimersByTimeAsync(3000);

    expect(model()?.limit).toEqual({ context: 16_384, output: 4096 });
    expect(model()?.body).toEqual({ max_tokens: 4096, temperature: 0 });
  } finally {
    store.close();
  }
});

it('applies only the selected model defaults, preserves variant precedence and withdraws hidden providers', async () => {
  const test = await setup();
  const store = await openServers(test.directory);
  const target = { id: 1, revision: 1 };
  const input = { id: 'alpha', parameters: {}, revision: 0, visible: false };

  const parameters = { max_tokens: 640, reasoning_effort: 'high', temperature: 0, top_p: 0.8 };

  try {
    store.save({ ...test.connection, allowHttp: true, name: 'Mac' });
    store.publish(target, test.view);
    store.configure(target, input);
    store.configure(target, { ...input, id: 'beta', parameters: { ...parameters, context: 8192 }, visible: true }, true);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await test.start();

    const models = test.providers.get('openchamber-omlx')?.models;

    expect(models).toHaveLength(1);

    expect(models?.[0]).toMatchObject({
      body: { ...parameters, chat_template_kwargs: { enable_thinking: true } },
      capabilities: { input: ['text', 'image'], tools: true },
      id: 'beta',
      limit: { context: 8192, output: 640 },
    });

    expect(models?.[0]?.body).not.toHaveProperty('context');

    expect(models?.[0]?.variants.slice(0, 2)).toEqual([
      { body: { chat_template_kwargs: { enable_thinking: false }, reasoning_effort: null }, id: 'off' },
      { body: { chat_template_kwargs: null, reasoning_effort: null }, id: 'auto' },
    ]);

    store.configure(target, { ...input, id: 'beta', revision: 1 });
    await expect(test.chat()).rejects.toThrow('connection changed');
    test.configure([]);

    await vi.advanceTimersByTimeAsync(3000);

    expect(test.providers.size).toBe(0);
    expect(test.upstream.state.chats).toEqual([]);
  } finally {
    store.close();
  }
});

it('reloads after first publication, skips occupied IDs and removes revoked entries', async () => {
  const test = await setup();

  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

  await test.start();

  expect(test.providers.size).toBe(0);

  const store = await openServers(test.directory);
  const target = { id: 1, revision: 1 };

  try {
    store.save({ ...test.connection, allowHttp: true, name: 'Mac' });
    store.publish(target, test.view);

    await vi.advanceTimersByTimeAsync(3000);

    expect(test.providers.has('openchamber-omlx')).toBe(true);

    test.existing.add('openchamber-omlx');

    await test.replay();

    expect(test.providers.size).toBe(0);
    expect(await test.chat()).toBeUndefined();

    test.existing.clear();
    test.configure(['openchamber-omlx']);

    await vi.advanceTimersByTimeAsync(3000);

    expect(test.providers.size).toBe(0);

    test.configure(['omlx']);

    await vi.advanceTimersByTimeAsync(3000);

    expect(test.providers.size).toBe(1);

    store.publish(target, { ...test.view, inventoryError: 'timeout' });

    await vi.advanceTimersByTimeAsync(3000);

    expect(test.providers.size).toBe(1);

    store.publish(target, { ...test.view, catalogError: 'forbidden', inventoryError: 'timeout' });

    await vi.advanceTimersByTimeAsync(3000);

    expect(test.providers.size).toBe(0);
  } finally {
    store.close();
  }
});

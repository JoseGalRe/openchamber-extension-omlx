import { afterEach, expect, it, vi } from 'vite-plus/test';

import { fakeOmlx } from 'tests/fixtures/fake-omlx/fake-omlx.ts';

import { createClient } from './client.ts';

const connection = { apiKey: 'test-credential', origin: 'https://example.test' };

afterEach(() => {
  vi.restoreAllMocks();
});

it('bounds telemetry and distinguishes invalid payloads, disconnects and deadlines', async () => {
  const client = createClient(connection, new AbortController().signal);
  const fetchMock = vi.spyOn(globalThis, 'fetch');

  for (const body of [null, '{', 'a'.repeat(8_000_001)]) {
    fetchMock.mockResolvedValueOnce(new Response(body));
    expect(await client.activity(false)).toEqual({ error: 'invalid-data', value: null });
  }

  fetchMock.mockRejectedValue(new TypeError('offline'));
  expect(await client.activity(false)).toEqual({ error: 'unreachable', value: null });
  vi.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort());
  expect(await client.activity(false)).toEqual({ error: 'timeout', value: null });
});

it('keeps absent telemetry distinct from zero and aggregates only complete counters', async () => {
  const client = createClient(connection, new AbortController().signal);
  const model = { active_requests: 1, generating: [{}], id: 'a', prefilling: [], waiting_requests: 0 };

  vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(Response.json({ active_requests: 0, models_loading: 0, version: '0.8.7', waiting_requests: 0 }))
    .mockResolvedValueOnce(Response.json({ active_models: { models: [model] } }));

  expect(await client.activity(false)).toMatchObject({
    value: {
      active: 1,
      average: null,
      cache: null,
      limit: null,
      loaded: null,
      memory: null,
      models: [{ elapsed: null, generated: null, prompt: null, speed: null }],
      prefill: null,
      waiting: 0,
    },
  });
});

it('keeps missing concurrent request measurements distinct from zero', async () => {
  const client = createClient(connection, new AbortController().signal);

  const model = {
    active_requests: 2,
    generating: [{ generated_tokens: 0 }, { request_id: 'private' }],
    id: 'a',
    prefilling: [],
    waiting_requests: 0,
  };

  vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(Response.json({ active_requests: 2, models_loading: 0, version: '0.8.7', waiting_requests: 0 }))
    .mockResolvedValueOnce(Response.json({ active_models: { models: [model] } }));

  const result = await client.activity(false);

  expect(result.value?.models[0]?.requests).toEqual([
    { elapsed: null, generated: 0, speed: null },
    { elapsed: null, generated: null, speed: null },
  ]);
});

it('rejects ambiguous inventory, preflight failures and unverified command outcomes', async ({ onTestFinished }) => {
  const { origin, server, state } = await fakeOmlx();

  onTestFinished(() => {
    server.close();
    server.closeAllConnections();
  });

  const client = createClient({ ...connection, origin }, new AbortController().signal);
  const input = { action: 'load', id: 'beta', origin } as const;
  const original = fetch;
  const fetchMock = vi.spyOn(globalThis, 'fetch');

  expect(await client.change({ ...input, origin: connection.origin })).toBe('stale');
  expect(fetchMock).not.toHaveBeenCalled();

  fetchMock.mockImplementation((url, init) => String(url).endsWith('/health')
    ? Promise.resolve(Response.json({}, { status: 503 }))
    : original(url, init));

  expect(await client.change(input)).toBe('unreachable');
  fetchMock.mockImplementation(original);
  state.malformed = true;
  expect(await client.change(input)).toBe('invalid-data');
  state.malformed = false;

  fetchMock.mockImplementation((url, init) => String(url).endsWith('/api/status')
    ? Promise.resolve(Response.json({}, { status: 403 }))
    : original(url, init));

  expect(await client.change(input)).toBe('forbidden');
  fetchMock.mockImplementation(original);
  state.models.push(...state.models.slice(0, 1));
  expect(await client.change(input)).toBe('invalid-data');
  state.models.pop();
  expect(state.writes).toEqual([]);

  for (const status of [500, 200]) {
    fetchMock.mockImplementation((url, init) => init?.method === 'POST'
      ? Promise.resolve(Response.json({}, { status }))
      : original(url, init));

    expect(await client.change(input)).toBe('unknown');
  }
});

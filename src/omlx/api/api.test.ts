import { afterEach, expect, it, vi } from 'vite-plus/test';

import { fakeOmlx } from 'tests/fixtures/fake-omlx/fake-omlx.ts';

import { createApi } from './api.ts';

const connection = { apiKey: 'test-credential', origin: 'https://example.test' };

afterEach(() => {
  vi.restoreAllMocks();
});

it('allows only the public probe without a key and rejects unsafe model parameters before fetching', async () => {
  const loading = Response.json({ status: 'loading' }, { status: 503 });
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(loading);
  const api = createApi({ ...connection, apiKey: null }, new AbortController().signal);

  expect(await api.default.health()).toEqual({ error: 'loading', value: null });
  expect(fetchMock.mock.calls[0]?.[0]).toBe('https://example.test/health');
  expect(fetchMock.mock.calls[0]?.[1]?.headers).toEqual(new Headers({ accept: 'application/json' }));

  const failure = { error: 'missing-key', value: null };

  expect(await api.default.listModels()).toEqual(failure);
  expect(await api.default.listModelsStatus()).toEqual(failure);
  expect(await api.default.serverStatus()).toEqual(failure);
  expect(await api.default.telemetry()).toEqual(failure);
  expect(await api.admin.getServerActivity()).toEqual(failure);
  expect(await api.default.loadModel('alpha')).toBe('missing-key');

  for (const id of ['..', 'a/b', 'a?key=1', 'a%2Fb', 'a'.repeat(513)]) {
    expect(await api.default.unloadModel(id)).toBe('rejected');
  }

  expect(fetchMock).toHaveBeenCalledOnce();
});

it('reads only the fields required by each status consumer', async () => {
  const api = createApi(connection, new AbortController().signal);

  const status = { active_requests: 0, models_loading: 0, version: '0.8.7', waiting_requests: 0 };

  const body = { ...status, avg_generation_tps: -1, private: 'discard' };

  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json(body)).mockResolvedValueOnce(Response.json(body));

  expect(await api.default.serverStatus()).toEqual({ error: null, value: status });
  expect(await api.default.telemetry()).toEqual({ error: 'invalid-data', value: null });
});

it('keeps catalog and residency available when optional chat metadata is invalid', async () => {
  const api = createApi(connection, new AbortController().signal);

  const identity = { id: 'alpha', model_type: 'llm' };

  const model = { ...identity, is_helper: false, is_hidden: false, is_loading: false, loaded: true, pinned: false };

  vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(Response.json({ data: [{ ...identity, max_model_len: -1 }] }))
    .mockResolvedValueOnce(Response.json({ models: [{ ...model, reasoning_levels: ['invalid#variant'] }] }));

  expect(await api.default.listModels()).toEqual({ error: null, value: { data: [identity] } });
  expect(await api.default.listModelsStatus()).toEqual({ error: null, value: { models: [model] } });
});

it('strips extra upstream fields and makes a single POST for each requested transition', async ({ onTestFinished }) => {
  const { origin, server, state } = await fakeOmlx();

  onTestFinished(() => {
    server.close();
    server.closeAllConnections();
  });

  const api = createApi({ ...connection, origin }, new AbortController().signal);

  state.active = 1;

  const activity = await api.admin.getServerActivity();
  const inventory = await api.default.listModelsStatus();
  const catalog = await api.default.listModels();

  expect(activity.value?.active_models.models[0]?.generating[0]).toEqual({
    elapsed_seconds: 12,
    generated_tokens: 584,
    prompt_tokens: 2048,
    tokens_per_second: 48.6,
  });

  expect(inventory.value?.models[0]).not.toHaveProperty('model_path');
  expect(catalog.value?.data[0]).toEqual({ id: 'alpha', max_model_len: 32_768, model_type: 'vlm' });

  state.active = 0;

  expect(await api.default.loadModel('beta')).toBeNull();
  expect(await api.default.unloadModel('beta')).toBeNull();
  expect(state.writes).toEqual(['/v1/models/beta/load', '/v1/models/beta/unload']);
});

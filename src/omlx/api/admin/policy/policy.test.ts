import { expect, it } from 'vite-plus/test';

import { benchmarks, inventory, policyBody } from './policy.ts';

it('keeps private inventory fields out of the projection and sends only the reviewed changes', () => {
  const before = { alias: 'old', defaultModel: 'alpha', id: 'alpha', loaded: false, pinned: false, ttl: 60 };
  const after = { ...before, alias: null, defaultModel: null, ttl: null };

  expect(JSON.parse(policyBody({ after, before }))).toEqual({ is_default: false, model_alias: null, ttl_seconds: null });
  expect(JSON.parse(policyBody({ after: { ...before, pinned: true }, before }))).toEqual({ is_pinned: true });

  const row = {
    id: 'alpha',
    is_default: true,
    is_loading: false,
    loaded: false,
    model_type: 'llm',
    pinned: false,
  };

  expect(inventory.parse({ models: [{ ...row, model_path: '/private', settings: { prompt: 'private' } }] }))
    .toEqual({
      models: [{ ...row, failed: false, settings: { decoding: {}, replacementBlock: 'all', restricted: false, sampling: {} } }],
    });
});

it('projects explicit generation settings and resets only reviewed fields with null', () => {
  const model = {
    id: 'alpha',
    is_default: false,
    is_loading: false,
    loaded: true,
    model_context_length: 65_536,
    model_type: 'llm',
    pinned: false,
  };

  const settings = { max_context_window: 8192, max_tokens: null, temperature: 0, top_k: 20 };

  const { models } = inventory.parse({
    models: [{ ...model, settings }, { ...model, settings: { ...settings, top_k: 200 } }],
  });

  const generation = { context: 8192, temperature: 0, top_k: 20 };

  expect(models[0]?.settings?.generation).toEqual(generation);
  expect(models[1]?.settings?.generation).toBeNull();

  const before = { alias: null, defaultModel: null, generation, id: 'alpha', loaded: true, pinned: false, ttl: null };
  const after = { ...before, generation: { max_tokens: 4096, temperature: 0 } };

  expect(JSON.parse(policyBody({ after, before }))).toEqual({ max_context_window: null, max_tokens: 4096, top_k: null });
});

it('sends explicit false for switches, null for inheritance and omits unchanged tool settings', () => {
  const reasoning = { budget: 1024, cache: true, enabled: true, history: false, limited: true, tools: 4096 } as const;
  const before = { alias: null, defaultModel: null, id: 'alpha', loaded: true, pinned: false, reasoning, ttl: null };
  const after = { ...before, reasoning: { cache: false, enabled: false, tools: 4096 } };

  expect(JSON.parse(policyBody({ after, before }))).toEqual({
    cache_reasoning_output: false,
    enable_thinking: false,
    preserve_thinking: null,
    thinking_budget_enabled: false,
    thinking_budget_tokens: null,
  });

  const row = {
    id: 'alpha',
    is_default: true,
    is_loading: false,
    loaded: true,
    model_type: 'llm',
    pinned: false,
    settings: { enable_thinking: 'yes', thinking_budget_enabled: false },
  };

  expect(inventory.parse({ models: [row] }).models[0]?.settings?.reasoning).toBeNull();
});

it('requires a known benchmark state and checks pending queues where available', () => {
  for (const endpoint of benchmarks) {
    expect(endpoint.schema.safeParse({}).success).toBe(false);
    expect(endpoint.schema.parse({ queue: [], running: false })).toBe(false);
    expect(endpoint.schema.parse({ queue: [], running: true })).toBe(true);
    expect(endpoint.schema.parse({ queue: [{}], running: false })).toBe(!endpoint.path.includes('context'));
  }
});

import { deflateSync } from 'node:zlib';

import { expect, it } from 'vite-plus/test';

import { decodeRecipe, previewReplacement, recommended } from './replacement.ts';

const before = { alias: 'dev', defaultModel: 'beta', id: 'alpha', loaded: true, pinned: false, ttl: 30 };

function encode(data: unknown) {
  const bytes = deflateSync(JSON.stringify(data));

  return `omlx-recipe:1:${bytes.toString('base64url')}`;
}

it('bounds versioned, compressed recipe input and strips benchmark labels', async () => {
  const raw = { benchmark_context: 'short', temperature: 0, top_k: 10 };
  const many = Object.fromEntries(Array.from({ length: 121 }, (_, index) => [`field${index}`, index]));

  expect(await decodeRecipe(` ${encode(raw)} `)).toEqual({ error: null, value: { temperature: 0, top_k: 10 } });

  for (const text of [
    'omlx-recipe:2:abcd',
    'omlx-recipe:1:x',
    'omlx-recipe:1:broken',
    `omlx-recipe:1:${'a'.repeat(8193)}`,
    encode(many),
    encode({ temperature: [1] }),
    encode({ extra: 'a'.repeat(501) }),
    encode({ extra: 'a'.repeat(16_385) }),
  ]) {
    expect(await decodeRecipe(text)).toEqual({ error: 'invalid-recipe', value: null });
  }
});

it('resets omitted sampling and budget overrides but retains out-of-scope tool and history settings', () => {
  const reasoning = { budget: 1024, cache: false, enabled: true, history: true, limited: true, tools: 512 } as const;
  const current = { ...before, generation: { top_k: 20 }, reasoning, thinkingDefault: true };
  const raw = { dflash_enabled: false, temperature: 0.5, turboquant_kv_bits: 4 };

  expect(previewReplacement(current, raw, 'recipe').value).toEqual({
    ...current,
    generation: { temperature: 0.5 },
    reasoning: { cache: false, history: true, tools: 512 },
  });

  expect(previewReplacement(current, { enable_thinking: false }, 'recipe').value?.reasoning)
    .toEqual({ cache: false, enabled: false, history: true, tools: 512 });

  expect(previewReplacement(current, { max_tool_result_tokens: 256 }, 'recipe').value?.reasoning?.tools).toBe(256);
});

it('rejects hidden changes, invalid limits, unsupported features and no-op imports', () => {
  for (const raw of [
    {},
    { temperature: 0.7, trust_remote_code: true },
    { dflash_draft_model: '/private', dflash_enabled: true },
    { max_context_window: 1024, max_tokens: 2048 },
    { temperature: -1 },
    { enable_thinking: true },
    { preserve_thinking: 'no' },
  ]) {
    expect(previewReplacement(before, raw, 'recipe')).toEqual({ error: 'unsafe-replacement', value: null });
  }

  const generation = { temperature: 0 };

  expect(previewReplacement({ ...before, generation }, generation, 'recipe').error).toBe('unchanged');
});

it('clears model identity overrides and leaves another default model and native context alone', () => {
  const endpoint = recommended(before.id);
  const raw = endpoint.schema.parse({ max_context_window: 32_768, temperature: 0.7 });

  expect(endpoint.path).toBe('/admin/api/models/alpha/generation_config');

  expect(previewReplacement({ ...before, active: 'code', pinned: true }, raw, 'reset').value).toEqual({
    ...before,
    alias: null,
    generation: { temperature: 0.7 },
    ttl: null,
  });
});

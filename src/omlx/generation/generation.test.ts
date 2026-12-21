import { expect, it } from 'vite-plus/test';

import { chatEdit, contextLimit, defaultOutput, isCompatible, readSettings } from './generation.ts';

it('bounds local budgets when the catalog shrinks or no longer advertises a context', () => {
  const model = { context: 16_384, id: 'demo' };

  expect(contextLimit(model, 32_768)).toBe(16_384);
  expect(contextLimit({ id: model.id })).toBe(8192);
  expect(defaultOutput(8193)).toBe(2049);
  expect(defaultOutput(32_768)).toBe(4096);
  expect(isCompatible(model, { context: 8192, max_tokens: 8192 })).toBe(true);
  expect(isCompatible(model, { context: 8192, max_tokens: 8193 })).toBe(false);
  expect(isCompatible(model, { context: 32_768 })).toBe(false);
  expect(isCompatible(model, { thinking_budget: 1024 })).toBe(false);
});

it('preserves zero overrides but reserves tool verification for stored results', () => {
  const edit = { id: 'demo', parameters: { temperature: 0 }, revision: 1, visible: true };

  const saved = { ...edit, tools: true };

  expect(chatEdit.parse(edit)).toEqual(edit);
  expect(chatEdit.safeParse(saved).success).toBe(false);
  expect(readSettings(JSON.stringify([saved])).get(edit.id)).toEqual(saved);
  expect(() => readSettings(JSON.stringify([{ ...saved, parameters: { stream: false } }]))).toThrow('stream');
});

import { expect, it } from 'vite-plus/test';

import { canEditReasoning, isSameReasoning } from './reasoning.ts';

const model = {
  alias: null,
  defaultModel: null,
  id: 'alpha',
  loaded: true,
  pinned: false,
  ttl: null,
};

it('keeps tools independent of template support and rejects invalid limits', () => {
  expect(canEditReasoning(model, { tools: 1 })).toBe(true);
  expect(canEditReasoning(model, { tools: 0 })).toBe(false);
  expect(canEditReasoning(model, { tools: 1.5 })).toBe(false);
  expect(canEditReasoning(model, { enabled: true })).toBe(false);
  expect(canEditReasoning(model, null)).toBe(false);
  expect(canEditReasoning({ ...model, reasoning: null }, {})).toBe(false);
  expect(isSameReasoning({}, { enabled: false })).toBe(false);
  expect(isSameReasoning({ cache: undefined }, undefined)).toBe(true);
});

it('requires a valid budget and checks history support even when the default is off', () => {
  const current = { ...model, thinkingDefault: false };
  const reasoning = { budget: 512, limited: true } as const;

  expect(canEditReasoning(current, reasoning)).toBe(true);
  expect(canEditReasoning(current, { ...reasoning, enabled: false })).toBe(false);
  expect(canEditReasoning(current, { limited: true })).toBe(false);
  expect(canEditReasoning(current, { budget: 512 })).toBe(false);
  expect(canEditReasoning(current, { ...reasoning, history: true })).toBe(false);
  expect(canEditReasoning({ ...current, canPreserve: true }, { ...reasoning, history: true })).toBe(true);
  expect(canEditReasoning({ ...current, reasoning }, undefined)).toBe(true);
  expect(canEditReasoning({ ...current, reasoning: { budget: 512 } }, { budget: 512, cache: false })).toBe(true);
});

import { expect, it } from 'vite-plus/test';

import { isPolicyVerified, isSamePolicy, policyRequest } from './policy.ts';

it('validates native and requested limits without trusting a modified ceiling or unsupported overrides', () => {
  const before = { alias: null, defaultModel: null, id: 'alpha', loaded: false, nativeContext: 8192, pinned: false, ttl: null };
  const after = { ...before, generation: { context: 8192, max_tokens: 8192, top_k: 0 } };

  expect(policyRequest.safeParse({ after, before }).success).toBe(true);
  expect(policyRequest.safeParse({ after: { ...after, nativeContext: 9000 }, before }).success).toBe(false);
  expect(policyRequest.safeParse({ after, before: { ...before, generation: null } }).success).toBe(false);
  expect(isPolicyVerified({ after, before }, { ...after, active: 'other' })).toBe(false);
  expect(isPolicyVerified({ after, before }, { ...after, generation: { top_k: 0 } })).toBe(false);

  for (const generation of [
    { context: 8193 },
    { max_tokens: 8193 },
    { context: 4096, max_tokens: 4097 },
    { max_tokens: 0 },
    { top_k: 1.5 },
    { temperature: -1 },
    { min_p: 2 },
    { frequency_penalty: 0 },
    null,
  ]) {
    expect(policyRequest.safeParse({ after: { ...before, generation }, before }).success).toBe(false);
  }
});

it('requires isolated, reversible visibility changes and protects the server default', () => {
  const before = { alias: null, defaultModel: 'beta', id: 'alpha', loaded: true, pinned: false, ttl: null };
  const after = { ...before, hidden: true };

  expect(policyRequest.safeParse({ after, before }).success).toBe(true);
  expect(policyRequest.safeParse({ after: before, before: after }).success).toBe(true);
  expect(policyRequest.safeParse({ after: { ...after, pinned: true }, before }).success).toBe(false);
  expect(policyRequest.safeParse({ after: { ...after, alias: 'a' }, before: after }).success).toBe(false);

  const acceleration = {
    choices: [],
    failed: false,
    issue: null,
    revision: 'a'.repeat(64),
    tuning: { block: null, draft: null, enabled: false, group: 64, quant: 4, verify: null },
  };

  expect(policyRequest.safeParse({ after: { ...after, acceleration }, before }).success).toBe(false);

  const preferred = { ...before, defaultModel: before.id };

  expect(policyRequest.safeParse({ after: { ...preferred, hidden: true }, before: preferred }).success).toBe(false);
});

it('accepts reads and scoped edits but rejects extra fields, no-ops and unrelated changes', () => {
  const before = { alias: null, defaultModel: 'beta', id: 'alpha', loaded: true, pinned: false, ttl: null };

  expect(policyRequest.safeParse({ id: 'alpha' }).success).toBe(true);
  expect(policyRequest.safeParse({ id: '../alpha' }).success).toBe(false);
  expect(isSamePolicy(before, { ...before })).toBe(true);

  for (const changes of [{ alias: 'vision' }, { defaultModel: 'alpha' }, { ttl: 90 }, { pinned: true }]) {
    const after = { ...before, ...changes };

    expect(policyRequest.safeParse({ after, before }).success).toBe(true);
    expect(isSamePolicy(before, after)).toBe(false);
  }

  for (const changes of [
    {},
    { id: 'beta' },
    { loaded: false },
    { defaultModel: null },
    { alias: ' ' },
    { ttl: 0 },
    { ttl: -1 },
    { pinned: true, ttl: 60 },
    { pinned: true, trust_remote_code: true },
  ]) {
    expect(policyRequest.safeParse({ after: { ...before, ...changes }, before }).success).toBe(false);
  }

  expect(policyRequest.safeParse({
    after: { ...before, alias: null, defaultModel: null, ttl: null },
    before: { ...before, alias: 'vision', defaultModel: 'alpha', ttl: 90 },
  }).success).toBe(true);
});

import { expect, it } from 'vite-plus/test';

import { getServerActivity } from './activity.ts';

it('keeps partial generation metrics and drops request text from active generations', () => {
  const metrics = { generated_tokens: 0, tokens_per_second: null };

  const model = {
    active_requests: 1,
    generating: [{ ...metrics, prompt: 'private' }],
    id: 'demo',
    prefilling: [],
    waiting_requests: 0,
  };

  const { schema } = getServerActivity;

  const data = schema.parse({ active_models: { models: [model] } });

  expect(data.active_models.models[0]?.generating).toEqual([metrics]);
  expect(schema.safeParse({ active_models: {} }).success).toBe(false);
});

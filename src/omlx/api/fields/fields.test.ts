import { expect, it } from 'vite-plus/test';

import { count, metric, modelId } from './fields.ts';

it('allows absent and fractional metrics but requires whole nonnegative counts', () => {
  for (const value of [undefined, null, 0.5]) {
    expect(metric.parse(value)).toBe(value);
    expect(count.safeParse(value).success).toBe(false);
  }

  expect(count.parse(0)).toBe(0);
  expect(metric.safeParse(-1).success).toBe(false);
  expect(count.safeParse(-1).success).toBe(false);
});

it('bounds upstream identifiers without truncating them', () => {
  const longest = 'x'.repeat(512);

  expect(modelId.parse(longest)).toBe(longest);
  expect(modelId.safeParse(`${longest}x`).success).toBe(false);
  expect(modelId.safeParse('').success).toBe(false);
});

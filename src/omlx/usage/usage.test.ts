import { expect, it } from 'vite-plus/test';

import { period, periods, usage } from './usage.ts';

it('accepts only supported calendar ranges and refuses incomplete history', () => {
  expect(periods.map((value) => period.parse(value))).toEqual(['today', 'yesterday', '7d']);
  expect(period.safeParse('today&model=other').success).toBe(false);
  expect(usage.safeParse({ available: true }).success).toBe(false);
});

import { expect, it } from 'vite-plus/test';

import { getUsage } from './usage.ts';

const counts = { completion_tokens: 0, requests: 0 };

const history = {
  available: false,
  daily: [{ ...counts, date: '2026-10-25' }],
  dropped_requests: 2,
  enabled: false,
  end: '2026-10-26T00:00:00+01:00',
  hourly: [],
  models: [],
  range: 'yesterday',
  start: '2026-10-25T00:00:00+02:00',
  totals: { ...counts, cache_efficiency: 0, generation_tps: null, prefill_tps: null, prompt_tokens: 0 },
};

it('retains both occurrences of a repeated hour and distinguishes missing averages from zero', () => {
  const { schema } = getUsage('yesterday');

  const result = schema.parse(history);

  expect(result).toMatchObject({ available: false, cache: null, dropped: 2, enabled: false, generation: null, utc: true });
  expect(result.buckets).toHaveLength(25);
  expect(result.buckets[2]?.label).toBe('00:00');
  expect(schema.safeParse({ ...history, range: 'today' }).success).toBe(false);
  expect(schema.safeParse({ ...history, start: history.end }).success).toBe(false);
  expect(schema.safeParse({ ...history, hourly: [{ ...counts, timestamp_hour: 1 }] }).success).toBe(false);
});

it('reads a week as seven server calendar dates', () => {
  const { path, schema } = getUsage('7d');

  const daily = Array.from({ length: 7 }, (_, index) => ({ ...counts, date: `2026-10-${19 + index}` }));

  const result = schema.parse({ ...history, daily, range: '7d', start: '2026-10-19T00:00:00+02:00' });

  expect(path).toBe('/admin/api/usage?range=7d&include_details=true');
  expect(result.buckets).toHaveLength(7);
  expect(result.buckets[6]).toEqual({ label: '2026-10-25', output: 0, requests: 0 });
  expect(result.utc).toBe(false);
});

import * as z from 'zod/mini';

import { count, modelId } from 'omlx/api/fields/fields.ts';

import type { GetEndpoint } from 'omlx/api/api.types.ts';
import type { Bucket, Period, Usage } from 'omlx/usage/usage.types.ts';

const HOUR = 3_600_000;
const rate = z.nullable(z.number().check(z.nonnegative()));

const counts = {
  completion_tokens: count,
  requests: count,
};

/**
 * Read the server's calendar history without requesting individual prompts or identifiers.
 *
 * @param range Validated period in server local time.
 *
 * @returns A fixed administrative read that normalizes the response for the frame.
 */
export function getUsage(range: Period): GetEndpoint<Usage> {
  const isWeekly = range === '7d';
  const days = isWeekly ? 7 : 1;

  const response = z.object({
    available: z.boolean(),
    daily: z.array(z.object({ ...counts, date: z.iso.date() })).check(z.length(days)),
    dropped_requests: count,
    enabled: z.boolean(),
    end: z.iso.datetime({ offset: true }),
    hourly: z.array(z.object({ ...counts, timestamp_hour: count })).check(z.maxLength(days * 25)),
    models: z.array(z.object({ ...counts, model_id: modelId })).check(z.maxLength(5000)),
    range: z.literal(range),
    start: z.iso.datetime({ offset: true }),
    totals: z.object({
      ...counts,
      cache_efficiency: z.number().check(z.gte(0), z.lte(1)),
      generation_tps: rate,
      prefill_tps: rate,
      prompt_tokens: count,
    }),
  }).check(z.refine(({ end, hourly, start }) => {
    const from = Date.parse(start);
    const until = Date.parse(end);
    const hours = (until - from) / HOUR;

    return Math.abs(hours - days * 24) <= 1
      && hourly.every((item) => item.timestamp_hour * 1000 >= from && item.timestamp_hour * 1000 < until);
  }));

  return {
    path: `/admin/api/usage?range=${range}&include_details=true`,
    requiresKey: true,
    schema: z.pipe(response, z.transform((data): Usage => {
      const { end, start, totals } = data;

      // Hourly rows are sparse. Keep repeated hours separate on a clock change.
      const from = Date.parse(start);
      const hours = (Date.parse(end) - from) / HOUR;
      const isUtc = !isWeekly && hours !== 24;
      const byHour = new Map(data.hourly.map((item) => [item.timestamp_hour * 1000, item]));

      function hour(_: unknown, index: number): Bucket {
        const time = from + index * HOUR;
        const row = byHour.get(time);

        return {
          label: isUtc ? new Date(time).toISOString().slice(11, 16) : `${String(index).padStart(2, '0')}:00`,
          output: row?.completion_tokens ?? 0,
          requests: row?.requests ?? 0,
        };
      }

      return {
        available: data.available,
        buckets: isWeekly
          ? data.daily.map((day) => ({ label: day.date, output: day.completion_tokens, requests: day.requests }))
          : Array.from({ length: Math.ceil(hours) }, hour),
        cache: totals.prompt_tokens ? totals.cache_efficiency * 100 : null,
        dropped: data.dropped_requests,
        enabled: data.enabled,
        generation: totals.generation_tps,
        input: totals.prompt_tokens,
        models: data.models.map((item) => ({ id: item.model_id, output: item.completion_tokens, requests: item.requests })),
        output: totals.completion_tokens,
        prefill: totals.prefill_tps,
        requests: totals.requests,
        start: start.slice(0, 10),
        utc: isUtc,
      };
    })),
  };
}

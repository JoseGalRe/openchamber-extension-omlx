import { createApi } from '../api/api.ts';
import { isSimpleId } from '../chat/chat.ts';
import { canChange } from '../models/models.ts';

import type { Activity } from '../activity/activity.types.ts';
import type { Connection } from '../connection/connection.types.ts';
import type { Command, Model, Problem, Snapshot } from '../models/models.types.ts';
import type { Client, Result } from './client.types.ts';

/**
 * Binds oMLX requests to one origin and credential.
 *
 * @param connection Stored origin and credential.
 * @param signal Cancellation signal for this client.
 *
 * @returns Validated reads and guarded residency changes.
 */
export function createClient(connection: Connection, signal: AbortSignal): Client {
  const api = createApi(connection, signal);

  async function activity(skipDetails: boolean): Promise<Result<Activity>> {
    const summary = await api.default.telemetry();

    if (summary.error) {
      return summary;
    }

    const info = summary.value;
    const details = skipDetails ? null : await api.admin.getServerActivity();

    const models = (details?.value?.active_models.models ?? []).map((item) => {
      const requests = item.generating;

      function total(field: 'generated_tokens' | 'prompt_tokens' | 'tokens_per_second') {
        let sum = 0;

        for (const entry of requests) {
          const value = entry[field];

          if (value === null || value === undefined) {
            return null;
          }

          sum += value;
        }

        return requests.length > 0 ? sum : null;
      }

      return {
        active: item.active_requests,
        elapsed: requests.length === 1 ? requests[0]?.elapsed_seconds ?? null : null,
        generated: total('generated_tokens'),
        generating: requests.length,
        id: item.id,
        prefilling: item.prefilling.length,
        prompt: total('prompt_tokens'),
        requests: requests.length > 1
          ? requests.map((entry) => ({
              elapsed: entry.elapsed_seconds ?? null,
              generated: entry.generated_tokens ?? null,
              speed: entry.tokens_per_second ?? null,
            }))
          : undefined,
        speed: total('tokens_per_second'),
        waiting: item.waiting_requests,
      };
    });

    return {
      error: null,
      value: {
        active: Math.max(info.active_requests, models.reduce((sum, item) => sum + item.active, 0)),
        average: info.avg_generation_tps ?? null,
        cache: info.cache_efficiency ?? null,
        detailError: skipDetails ? 'forbidden' : details?.error ?? null,
        limit: info.model_memory_max ?? null,
        loaded: info.loaded_models ?? null,
        loading: info.models_loading,
        memory: info.model_memory_used ?? null,
        models,
        prefill: info.avg_prefill_tps ?? null,
        waiting: Math.max(info.waiting_requests, models.reduce((sum, item) => sum + item.waiting, 0)),
      },
    };
  }

  async function inspect(): Promise<Result<Snapshot>> {
    const [probe, listing, info, visible] = await Promise.all([
      api.default.health(),
      api.default.listModelsStatus(),
      api.default.serverStatus(),
      api.default.listModels(),
    ]);

    if (probe.error) {
      return probe;
    }

    const pool = probe.value.engine_pool;

    const allowed = new Map(visible.value?.data
      .filter((item) => ['llm', 'vlm'].includes(item.model_type))
      .map((item) => [item.id, item]));

    const models: Model[] = [];
    const seen = new Set<string>();

    const items = listing.value?.models ?? [];

    for (const item of items) {
      if (seen.has(item.id)) {
        return { error: 'invalid-data', value: null };
      }

      seen.add(item.id);

      const actionable = isSimpleId(item.id) && !item.is_hidden && !item.is_helper;
      const catalogModel = allowed.get(item.id);
      const advertised = catalogModel?.max_model_len;
      const configured = item.max_context_window;

      models.push({
        actionable,
        chat: actionable && allowed.has(item.id) && ['llm', 'vlm'].includes(item.model_type),
        context: advertised && configured ? Math.min(advertised, configured) : advertised ?? configured,
        id: item.id,
        images: item.model_type === 'vlm' && catalogModel?.model_type === 'vlm',
        loaded: item.loaded,
        loading: item.is_loading,
        nativeContext: item.model_context_length,
        output: item.max_tokens,
        pinned: item.pinned,
        reasoningLevels: item.reasoning_levels,
      });
    }

    return {
      error: null,
      value: {
        active: info.value ? info.value.active_requests + info.value.waiting_requests + info.value.models_loading : null,
        catalogError: visible.error,
        defaultModel: probe.value.default_model,
        inventoryError: listing.error,
        job: null,
        limit: pool.final_ceiling,
        loaded: pool.loaded_count,
        memory: pool.current_model_memory,
        models,
        origin: connection.origin,
        statusError: info.error,
        total: pool.model_count,
        version: info.value?.version ?? null,
      },
    };
  }

  async function change(input: Command): Promise<null | Problem> {
    if (input.origin !== connection.origin) {
      return 'stale';
    }

    const before = await inspect();

    if (before.error) {
      return before.error;
    }

    if (before.value.inventoryError || before.value.statusError) {
      return before.value.inventoryError ?? before.value.statusError;
    }

    const item = before.value.models.find((entry) => entry.id === input.id);
    const isTarget = input.action === 'load';

    if (!item || item.loaded === isTarget || !item.actionable) {
      return 'stale';
    }

    if (!canChange(before.value, item)) {
      return 'busy';
    }

    const error = await (isTarget ? api.default.loadModel(item.id) : api.default.unloadModel(item.id));

    if (error) {
      return error;
    }

    const after = await api.default.listModelsStatus();
    const matches = after.value?.models.filter((entry) => entry.id === item.id);

    return matches?.length === 1 && matches[0]?.loaded === isTarget && !matches[0].is_loading ? null : 'unknown';
  }

  return { activity, change, inspect, usage: api.admin.getUsage };
}

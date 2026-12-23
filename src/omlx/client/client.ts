import { createHash } from 'node:crypto';

import { isTuningVerified, resolveAcceleration } from '../api/admin/acceleration/acceleration.ts';
import { canReplace, decodeRecipe, previewReplacement } from '../api/admin/replacement/replacement.ts';
import { createApi } from '../api/api.ts';
import { isSimpleId } from '../chat/chat.ts';
import { canChange } from '../models/models.ts';
import { isPolicyVerified, isSamePolicy } from '../policy/policy.ts';
import { canEdit, isVerified } from '../profiles/profiles.ts';

import type { Activity } from '../activity/activity.types.ts';
import type { Connection } from '../connection/connection.types.ts';
import type { Command, Model, Problem, Snapshot } from '../models/models.types.ts';
import type { Policy, PolicyEdit, PolicyRequest, Replacement, Source, TuningChange } from '../policy/policy.types.ts';
import type { Client, PolicyRead, Result } from './client.types.ts';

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
      const catalogModel = allowed.get(item.model_alias ?? item.id);
      const isChat = ['llm', 'vlm'].includes(item.model_type);
      const canRestore = isChat && !item.is_helper && !catalogModel && isSimpleId(item.id);
      const advertised = catalogModel?.max_model_len;
      const configured = item.max_context_window;

      models.push({
        actionable,
        chat: actionable && Boolean(catalogModel) && isChat,
        context: advertised && configured ? Math.min(advertised, configured) : advertised ?? configured,
        ...(item.is_hidden && { hidden: canRestore ? 'restorable' : 'restricted' }),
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

  async function readPolicy(
    id: string,
    includeProfiles: boolean,
    paths = new Map<string, string>(),
    source?: Source,
  ): Promise<PolicyRead> {
    const result = await api.admin.listPolicies();

    if (result.error) {
      return result;
    }

    const { models } = result.value;

    const matches = models.filter((entry) => entry.id === id);
    const defaults = models.filter((entry) => entry.is_default);
    const item = matches[0];

    if (!item || item.is_dflash_draft || matches.length !== 1 || defaults.length > 1
      || item.is_helper !== false || item.is_hidden === undefined || (includeProfiles && item.is_hidden)
      || !['llm', 'vlm'].includes(item.model_type)) {
      return { error: 'stale', value: null };
    }

    if (item.is_loading) {
      return { error: 'busy', value: null };
    }

    const value: Policy = {
      acceleration: resolveAcceleration(item, models, paths),
      active: item.settings?.active_profile_name ?? undefined,
      alias: item.settings?.model_alias ?? null,
      canPreserve: item.preserve_thinking_default || undefined,
      defaultModel: defaults[0]?.id ?? null,
      generation: item.settings?.generation,
      ...(item.is_hidden && { hidden: true }),
      id,
      loaded: item.loaded,
      nativeContext: item.model_context_length ?? undefined,
      pinned: item.pinned,
      reasoning: item.settings?.reasoning,
      thinkingDefault: item.thinking_default ?? undefined,
      ttl: item.settings?.ttl_seconds ?? null,
    };

    if (source && !canReplace(item, source)) {
      return { error: 'unsafe-replacement', value: null };
    }

    if (includeProfiles) {
      const lists = await api.admin.listProfiles(id);

      if (lists.error) {
        return lists;
      }

      const { compatible, profile, template } = lists.value;

      const sampling = item.settings?.sampling ?? {};
      const isRestricted = !compatible || Boolean(item.settings?.restricted);
      const snapshot = JSON.stringify([value, profile, template, sampling, isRestricted]);
      const revision = createHash('sha256').update(snapshot).digest('hex');

      value.library = { profile, restricted: isRestricted, revision, sampling, template };
    }

    return { error: null, storedDefault: item.settings?.is_default, value };
  }

  async function checkIdle(before: Policy, input: PolicyRequest): Promise<null | Problem> {
    const [checks, snapshot] = await Promise.all([api.admin.benchmarks(), inspect()]);

    if (snapshot.error) {
      return snapshot.error;
    }

    const view = snapshot.value;
    const issue = view.inventoryError ?? view.catalogError ?? view.statusError ?? checks.find((check) => check.error)?.error;

    if (issue) {
      return issue;
    }

    if ('source' in input && view.version !== '0.8.8') {
      return 'unsafe-replacement';
    }

    const item = view.models.find((entry) => entry.id === before.id
      && (before.hidden ? entry.hidden === 'restorable' : entry.chat));

    if (!item || item.loaded !== before.loaded || item.pinned !== before.pinned
      || ('after' in input && input.after.hidden && view.defaultModel === before.id)) {
      return 'stale';
    }

    if (view.active !== 0 || view.models.some((entry) => entry.loading) || checks.some((check) => check.value)) {
      return 'busy';
    }

    return null;
  }

  async function tune(input: TuningChange, before: Policy, paths: Map<string, string>): Promise<Result<Policy>> {
    // Normal settings may materialize defaults. Only a tuning edit depends on the full draft inventory.
    if (JSON.stringify(input.before.acceleration) !== JSON.stringify(before.acceleration)) {
      return { error: 'stale', value: null };
    }

    const result = await api.admin.updateAcceleration({ before, tuning: input.tuning }, paths);

    if (result && result !== 'unknown') {
      return { error: result, value: null };
    }

    const observed = await readPolicy(input.before.id, false);

    return observed.value && isTuningVerified(input, observed.value, !result)
      ? observed
      : { error: 'unknown', value: null };
  }

  async function replace(input: Replacement): Promise<Result<Policy>> {
    const { source } = input;

    const original = 'original' in input ? input.original : input.before;
    const current = await readPolicy(original.id, false, undefined, source);

    if (current.error) {
      return current;
    }

    const before = current.value;

    if (!isSamePolicy(original, before)) {
      return { error: 'stale', value: null };
    }

    const data = source === 'reset' ? await api.admin.recommended(before.id) : await decodeRecipe(source.recipe);

    if (data.error) {
      return data;
    }

    const reset = current.storedDefault ? 'reset-default' : 'reset';
    const preview = previewReplacement(before, data.value, source === 'reset' ? reset : 'recipe');

    if (preview.error || 'original' in input) {
      return preview;
    }

    if (!isSamePolicy(preview.value, input.after)) {
      return { error: 'stale', value: null };
    }

    const issue = await checkIdle(before, input);

    if (issue) {
      return { error: issue, value: null };
    }

    const error = await api.admin.replaceSettings(before.id, source);

    if (error && error !== 'unknown') {
      return { error, value: null };
    }

    const verified = await readPolicy(before.id, false, undefined, source);

    return verified.value && isPolicyVerified(input, verified.value) ? verified : { error: 'unknown', value: null };
  }

  async function editPolicy(input: PolicyEdit): Promise<Result<Policy>> {
    const id = 'edit' in input ? input.id : input.before.id;
    const paths = new Map<string, string>();
    const current = await readPolicy(id, 'edit' in input, paths);

    if (current.error) {
      return current;
    }

    const before = current.value;
    const eligible = 'edit' in input
      ? before.library && canEdit(before.library, input.edit)
      : isSamePolicy(input.before, before);

    if (!eligible) {
      return { error: 'stale', value: null };
    }

    const issue = await checkIdle(before, input);

    if (issue) {
      return { error: issue, value: null };
    }

    if ('tuning' in input) {
      return tune(input, before, paths);
    }

    const error = 'edit' in input ? await api.admin.updateProfile(id, input.edit) : await api.admin.updatePolicy(input);

    if (error && error !== 'unknown') {
      return { error, value: null };
    }

    // A lost response can still mean the write succeeded. Never replay a write.
    const verified = await readPolicy(id, 'edit' in input);

    const matches = verified.value && ('edit' in input
      ? isVerified(before, verified.value, input.edit)
      : isPolicyVerified(input, verified.value));

    return matches ? verified : { error: 'unknown', value: null };
  }

  function policy(input: PolicyRequest): Promise<Result<Policy>> {
    if ('source' in input) {
      return replace(input);
    }

    return 'id' in input && !('edit' in input) ? readPolicy(input.id, Boolean(input.profiles)) : editPolicy(input);
  }

  return { activity, change, inspect, policy, usage: api.admin.getUsage };
}

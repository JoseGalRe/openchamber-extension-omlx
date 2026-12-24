import { once } from 'node:events';
import { createServer } from 'node:http';
import { inflateSync } from 'node:zlib';

import * as z from 'zod/mini';

import { chatCompletionRequest } from '#root/src/omlx/api/default/chat/chat.ts';

import type { FakeModel, FakeServer, State } from './fake-omlx.types.ts';

const generation = z.object({
  cache_reasoning_output: z.nullish(z.boolean()),
  enable_thinking: z.nullish(z.boolean()),
  max_context_window: z.nullish(z.int()),
  max_tokens: z.nullish(z.int()),
  max_tool_result_tokens: z.nullish(z.int()),
  min_p: z.nullish(z.number()),
  presence_penalty: z.nullish(z.number()),
  preserve_thinking: z.nullish(z.boolean()),
  repetition_penalty: z.nullish(z.number()),
  temperature: z.nullish(z.number()),
  thinking_budget_enabled: z.optional(z.boolean()),
  thinking_budget_tokens: z.nullish(z.int()),
  top_k: z.nullish(z.int()),
  top_p: z.nullish(z.number()),
});

const settings = z.strictObject({
  ...generation.shape,
  dflash_block_size: z.nullish(z.int()),
  dflash_draft_model: z.nullish(z.string()),
  dflash_draft_quant_enabled: z.optional(z.boolean()),
  dflash_draft_quant_group_size: z.optional(z.int()),
  dflash_draft_quant_weight_bits: z.optional(z.int()),
  dflash_enabled: z.optional(z.boolean()),
  dflash_verify_mode: z.nullish(z.string()),
  is_default: z.optional(z.boolean()),
  is_hidden: z.optional(z.boolean()),
  is_pinned: z.optional(z.boolean()),
  model_alias: z.nullish(z.string()),
  ttl_seconds: z.nullish(z.int()),
});

/**
 * Starts a loopback oMLX fixture on an ephemeral port.
 *
 * @returns The isolated server and its controls.
 */
export async function fakeOmlx(): Promise<FakeServer> {
  const defaults = { is_helper: false, is_hidden: false, is_loading: false, model_type: 'vlm', pinned: false };

  const models: FakeModel[] = [
    { ...defaults, id: 'alpha', loaded: true, model_path: '/private/models', reasoning_levels: ['low', 'high', 'max'] },
    { ...defaults, id: 'beta', loaded: false, reasoning_levels: ['off', 'low', 'high', 'xhigh'] },
    { ...defaults, id: 'hidden', is_hidden: true, loaded: false },
    { ...defaults, id: 'embed', loaded: false, model_type: 'embedding' },
    { ...defaults, id: '../unsafe', loaded: false },
  ];

  const state: State = {
    active: 0,
    activityReads: 0,
    adminDenied: false,
    benchmark: false,
    block: Promise.resolve(),
    chats: [],
    defaultModel: 'alpha',
    deny: 0,
    denyWrites: false,
    generated: 584,
    loading: false,
    lost: false,
    malformed: false,
    models,
    recommendations: { temperature: 0.7 },
    redirect: false,
    version: '0.8.8',
    waiting: 0,
    writes: [],
  };

  const profile = { display_name: 'Code', name: 'code', settings: { temperature: 0 }, updated_at: '2026-11-11' };

  const overrides = new Map<string, Record<string, unknown>>();

  let isApplied = false;

  function updateOverrides(item: FakeModel, input: Record<string, unknown>, isTuning: boolean) {
    if (isTuning) {
      overrides.set(item.id, { ...overrides.get(item.id), ...input });

      return;
    }

    const values = generation.parse(input);

    if (Object.keys(values).length === 0) {
      return;
    }

    overrides.set(item.id, { ...overrides.get(item.id), ...values });

    if (item.id === 'alpha' && values.temperature !== undefined && values.temperature !== profile.settings.temperature) {
      isApplied = false;
    }

    if (values.max_context_window !== undefined) {
      item.max_context_window = values.max_context_window ?? undefined;
    }

    if (values.max_tokens !== undefined) {
      item.max_tokens = values.max_tokens ?? undefined;
    }
  }

  const server = createServer((request, response): Promise<void> | void => {
    function reply(body: unknown, code = 200) {
      response.writeHead(code, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify(body));
    }

    async function change(): Promise<void> {
      const match = /^\/v1\/models\/([^/]+)\/(load|unload)$/.exec(request.url ?? '');
      const item = models.find((m) => m.id === match?.[1]);

      if (!match || !item || request.method !== 'POST') {
        return reply({}, 404);
      }

      state.writes.push(match[0]);

      if (state.denyWrites) {
        return reply({}, 403);
      }

      await state.block;
      item.loaded = match[2] === 'load';

      if (state.lost) {
        response.destroy();
      } else {
        reply({ ok: true });
      }

      return undefined;
    }

    function health() {
      if (request.headers.authorization) {
        return reply({}, 400);
      }

      if (state.loading) {
        return reply({ status: 'loading' }, 503);
      }

      return reply({
        default_model: state.defaultModel,
        engine_pool: {
          current_model_memory: 16 * 2 ** 30,
          final_ceiling: 32 * 2 ** 30,
          loaded_count: models.filter((m) => m.loaded).length,
          model_count: models.length,
        },
        status: 'healthy',
      });
    }

    if (request.url === '/health') {
      return health();
    }

    if (state.deny || request.headers.authorization !== 'Bearer test-credential') {
      return reply({ detail: 'test-credential' }, state.deny || 401);
    }

    if (request.url === '/v1/models/status') {
      if (state.redirect) {
        response.writeHead(307, { location: '/private' }).end();

        return undefined;
      }

      return reply(state.malformed ? { models: [{ id: 'bad' }] } : { models });
    }

    if (request.url === '/api/status') {
      return reply({
        active_requests: state.active,
        avg_generation_tps: 45.8,
        avg_prefill_tps: 862,
        cache_efficiency: 76,
        loaded_models: models.filter((model) => model.loaded).map((model) => model.id),
        model_memory_max: 32 * 2 ** 30,
        model_memory_used: 16 * 2 ** 30,
        models_loading: 0,
        version: state.version,
        waiting_requests: state.waiting,
      });
    }

    function usage() {
      if (state.adminDenied) {
        return reply({ detail: 'test-credential' }, 403);
      }

      const counts = { completion_tokens: 240, requests: 3 };

      return reply({
        available: true,
        daily: [{ ...counts, date: '2026-12-21' }],
        dropped_requests: 0,
        enabled: true,
        end: '2026-12-22T00:00:00+01:00',
        hourly: [{ ...counts, timestamp_hour: Date.parse('2026-12-21T12:00:00+01:00') / 1000 }],
        models: [{ ...counts, model_id: 'alpha', private: 'test-credential' }],
        range: 'today',
        start: '2026-12-21T00:00:00+01:00',
        totals: { ...counts, cache_efficiency: 0.75, generation_tps: 48, prefill_tps: 800, prompt_tokens: 400 },
      });
    }

    function activity() {
      state.activityReads++;

      if (state.adminDenied) {
        return reply({ detail: 'test-credential' }, 401);
      }

      return reply({
        active_models: {
          models: models.filter((model) => model.loaded).map((model) => ({
            active_requests: state.active,
            generating: Array.from({ length: state.active }, () => ({
              elapsed_seconds: 12,
              generated_tokens: state.generated,
              prompt_tokens: 2048,
              request_id: 'private-request',
              tokens_per_second: 48.6,
            })),
            id: model.id,
            prefilling: [],
            waiting_requests: state.waiting,
          })),
        },
      });
    }

    async function updatePolicy(item: FakeModel, path: string) {
      state.writes.push(path);

      let body = '';

      request.setEncoding('utf8');

      for await (const part of request) {
        body += part;
      }

      const input = settings.safeParse(JSON.parse(body)).data;

      if (!input || state.denyWrites) {
        return reply({}, 403);
      }

      await state.block;

      if (input.is_default !== undefined) {
        state.defaultModel = input.is_default ? item.id : null;
      }

      if (input.ttl_seconds !== undefined) {
        item.ttl_seconds = input.ttl_seconds;
      }

      if (input.model_alias !== undefined) {
        item.model_alias = input.model_alias ?? undefined;
      }

      item.pinned = input.is_pinned ?? item.pinned;
      item.is_hidden = input.is_hidden ?? item.is_hidden;

      const isTuning = Object.keys(input).some((key) => key.startsWith('dflash_'));
      const requiresReload = item.loaded && isTuning;

      updateOverrides(item, input, isTuning);

      if (requiresReload && !state.deferred) {
        item.loaded = item.pinned;
      }

      if (state.lost) {
        response.destroy();
      } else {
        reply({
          auto_reloaded: requiresReload && !state.deferred && item.pinned,
          auto_unloaded: requiresReload && !state.deferred,
          model_id: item.id,
          reload_deferred: Boolean(state.deferred),
          requires_reload: requiresReload,
          settings: input,
          success: true,
        });
      }

      return undefined;
    }

    async function replace(item: FakeModel, path: string) {
      const isReset = path.endsWith('/reset');

      let raw = '';

      for await (const chunk of request) {
        raw += chunk;
      }

      state.writes.push(path);

      if (state.denyWrites || (isReset && raw)) {
        return reply({}, 403);
      }

      const values = { ...state.recommendations };

      if (isReset) {
        overrides.delete(item.id);
        item.model_alias = undefined;
        item.ttl_seconds = null;
        item.pinned = false;
        isApplied = false;

        if (state.defaultModel === item.id && state.metadata?.is_default !== false) {
          state.defaultModel = null;
        }

        updateOverrides(item, values, false);
      } else {
        const { recipe } = z.strictObject({ recipe: z.string() }).parse(JSON.parse(raw));
        const data = inflateSync(Buffer.from(recipe.slice('omlx-recipe:1:'.length), 'base64url'), { maxOutputLength: 16_384 });
        const stored = generation.parse(overrides.get(item.id) ?? {});

        overrides.set(item.id, {
          cache_reasoning_output: stored.cache_reasoning_output,
          max_tool_result_tokens: stored.max_tool_result_tokens,
          preserve_thinking: stored.preserve_thinking,
        });

        updateOverrides(item, generation.parse(JSON.parse(data.toString())), false);
      }

      const applied = generation.parse(overrides.get(item.id) ?? {});

      item.max_context_window = applied.max_context_window ?? undefined;
      item.max_tokens = applied.max_tokens ?? undefined;

      if (state.lost) {
        response.destroy();
      } else {
        reply({ applied, changed: true, model_id: item.id, skipped: [], success: true });
      }

      return undefined;
    }

    function library(path: string) {
      if (state.adminDenied) {
        return reply({}, 403);
      }

      if (path === '/admin/api/ms/status') {
        return reply({ available: false });
      }

      if (path === '/admin/api/hf/tasks') {
        return reply({ tasks: [] });
      }

      if (path === '/admin/api/hf/models') {
        return reply({
          models: models.map(({ id }) => ({
            display_name: id,
            name: id,
            path: `/private/models/${id}`,
            repo_id: null,
            size: 1024,
          })),
        });
      }

      if (path === '/admin/api/hf/recommendations') {
        return reply({ disk: { free_bytes: 4096, model_dir: '/private/models' } });
      }

      if (path === '/admin/api/hf/models/beta' && request.method === 'DELETE') {
        const index = models.findIndex((model) => model.id === 'beta');

        if (index === -1) {
          return reply({}, 404);
        }

        state.writes.push(path);
        models.splice(index, 1);

        return reply({ success: true });
      }

      if (path !== '/admin/api/reload' || request.method !== 'POST') {
        return reply({}, 404);
      }

      state.writes.push(path);

      return reply({ status: 'ok' });
    }

    function admin(path: string) {
      if (path === '/admin/api/usage?range=today&include_details=true') {
        return usage();
      }

      if (path === '/admin/api/activity') {
        return activity();
      }

      if (path === '/admin/api/models') {
        return reply({
          models: models.map((model) => ({
            ...model,
            is_default: model.id === state.defaultModel,
            settings: !isApplied && !model.model_alias && !model.ttl_seconds && model.id === 'alpha'
              && !overrides.has(model.id) && !state.metadata
              ? undefined
              : {
                  is_default: model.id === state.defaultModel,
                  is_pinned: model.pinned,
                  model_alias: model.model_alias,
                  ttl_seconds: model.ttl_seconds,
                  ...(isApplied && model.id === 'alpha' && { active_profile_name: profile.name, ...profile.settings }),
                  ...overrides.get(model.id),
                  ...state.metadata,
                },
          })),
        }, state.adminDenied ? 403 : 200);
      }

      if (path === '/admin/api/models/alpha/profiles') {
        return reply({ profiles: [profile] });
      }

      if (path === '/admin/api/profile-templates') {
        return reply({ templates: [] });
      }

      if (path === '/admin/api/profile-fields') {
        return reply({
          universal: [
            'max_context_window',
            'max_tokens',
            'temperature',
            'top_p',
            'top_k',
            'min_p',
            'repetition_penalty',
            'presence_penalty',
            'force_sampling',
            'enable_thinking',
            'preserve_thinking',
            'cache_reasoning_output',
            'thinking_budget_enabled',
            'thinking_budget_tokens',
            'gpu_power_limit_w',
            'reasoning_parser',
            'guided_grammar_enabled',
            'guided_grammar',
            'max_tool_result_tokens',
            'chat_template_kwargs',
            'forced_ct_kwargs',
          ],
        });
      }

      if (path === '/admin/api/models/alpha/profiles/code/apply' && request.method === 'POST') {
        state.writes.push(path);
        isApplied = true;

        return reply({ model_id: 'alpha', settings: profile.settings });
      }

      if (['/admin/api/bench/accuracy/queue/status', '/admin/api/bench/active', '/admin/api/bench/context/active']
        .includes(path)) {
        return reply({ queue: state.benchmark ? [{}] : [], running: false });
      }

      return modelSettings(path);
    }

    function modelSettings(path: string) {
      if (path === '/admin/api/models/alpha/generation_config' && request.method === 'GET') {
        return reply({ ...state.recommendations, max_context_window: 32_768 });
      }

      const model = models.find((item) => ['/recipe', '/reset']
        .some((suffix) => path === `/admin/api/models/${item.id}/settings${suffix}`));

      if (model && request.method === 'POST') {
        return replace(model, path);
      }

      const target = models.find((item) => path === `/admin/api/models/${item.id}/settings`);

      return target && request.method === 'PUT' ? updatePolicy(target, path) : reply({}, 404);
    }

    if (request.url && /^\/admin\/api\/(?:hf\/|ms\/|reload$)/.test(request.url)) {
      return library(request.url);
    }

    if (request.url?.startsWith('/admin/')) {
      return admin(request.url);
    }

    if (request.url === '/v1/models') {
      return reply({
        data: models.filter((m) => !m.is_hidden)
          .map((model) => ({ ...model, id: model.model_alias ?? model.id, max_model_len: 32_768 })),
      });
    }

    if (request.url === '/v1/chat/completions' && request.method === 'POST') {
      let body = '';

      request.setEncoding('utf8');

      request.on('data', (chunk: string) => {
        body += chunk;
      });

      request.on('end', (): void => {
        const input = chatCompletionRequest.safeParse(JSON.parse(body));
        const model = models.find((item) => item.id === input.data?.model);

        if (!model) {
          return reply({}, 400);
        }

        state.chats.push(model.id);

        const info = { created: 1, id: 'test', model: model.id, object: 'chat.completion.chunk' };

        response.writeHead(200, { 'content-type': 'text/event-stream' });

        const last = input.data?.messages.at(-1);

        if (typeof last?.content === 'string' && last.content.startsWith('Call get_code once')) {
          const first = { function: { name: 'get_code' }, id: 'check', index: 0, type: 'function' };
          const second = { function: { arguments: '{}' }, index: 0 };

          for (const call of [first, second]) {
            const delta = { tool_calls: [call] };

            response.write(`data: ${JSON.stringify({ ...info, choices: [{ delta, index: 0 }] })}\n\n`);
          }

          response.write('data: {"choices":[{"delta":{},"finish_reason":"tool_calls","index":0}]}\n\n');
          response.end('data: [DONE]\n\n');

          return;
        }

        const content = last?.role === 'tool' ? last.content : 'omlx-ok';

        response.write(`data: ${JSON.stringify({
          ...info,
          choices: [{ delta: { content, role: 'assistant' }, finish_reason: null, index: 0 }],
        })}\n\n`);

        response.write(`data: ${JSON.stringify({
          ...info,
          choices: [{ delta: {}, finish_reason: 'stop', index: 0 }],
        })}\n\n`);

        response.end('data: [DONE]\n\n');

        return undefined;
      });

      return undefined;
    }

    return change();
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  const address = server.address();

  if (!address || typeof address === 'string') {
    throw new Error('Expected a TCP port.');
  }

  return { origin: `http://127.0.0.1:${address.port}`, server, state };
}

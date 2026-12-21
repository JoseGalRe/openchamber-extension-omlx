import { once } from 'node:events';
import { createServer } from 'node:http';

import { chatCompletionRequest } from '#root/src/omlx/api/default/chat/chat.ts';

import type { FakeModel, FakeServer, State } from './fake-omlx.types.ts';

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
    block: Promise.resolve(),
    chats: [],
    deny: 0,
    denyWrites: false,
    generated: 584,
    loading: false,
    lost: false,
    malformed: false,
    models,
    redirect: false,
    waiting: 0,
    writes: [],
  };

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
        default_model: 'alpha',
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
        version: '0.8.7',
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

    if (request.url === '/admin/api/usage?range=today&include_details=true') {
      return usage();
    }

    if (request.url === '/admin/api/activity') {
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

    if (request.url === '/v1/models') {
      return reply({ data: models.filter((m) => !m.is_hidden).map((model) => ({ ...model, max_model_len: 32_768 })) });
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

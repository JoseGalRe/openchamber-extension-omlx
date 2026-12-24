import { createServer } from 'node:http';

import { createApi } from 'omlx/api/api.ts';
import { canUseTools } from 'omlx/api/default/chat/probe/probe.ts';
import { createClient } from 'omlx/client/client.ts';
import { chatEdit } from 'omlx/generation/generation.ts';
import { libraryRequest, taskKey } from 'omlx/library/library.ts';
import { command } from 'omlx/models/models.ts';
import { policyRequest, requiresCatalogRefresh } from 'omlx/policy/policy.ts';
import { serverInput, serverRef } from 'omlx/servers/servers.ts';
import { period } from 'omlx/usage/usage.ts';

import { createJobs } from '../jobs/jobs.ts';
import { openServers } from '../servers/servers.ts';

import type { Jobs } from '../jobs/jobs.types.ts';
import type { ServerStore } from '../servers/servers.types.ts';
import type { Send, Target } from './service.types.ts';
import type { Client } from 'omlx/client/client.types.ts';
import type { Connection } from 'omlx/connection/connection.types.ts';
import type { LibraryPage } from 'omlx/library/library.types.ts';
import type { Policy } from 'omlx/policy/policy.types.ts';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';

const POST_ROUTES = new Set(['chat', 'commands', 'library', 'policy', 'probe']);
const ROUTE = /^\/servers\/(\d+)\/(\d+)\/(?:(snapshot|commands|activity|chat|probe|policy|library)|usage\/([^/]+))$/;

async function readBody(request: IncomingMessage): Promise<unknown> {
  let body = '';

  request.setEncoding('utf8');

  for await (const chunk of request) {
    body += chunk;

    if (body.length > 16_384) {
      return null;
    }
  }

  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

async function usage(context: Target, client: Client, value: string) {
  const { send, store, target } = context;

  const range = period.safeParse(value);

  if (!range.success) {
    return send(404, { error: 'rejected' });
  }

  const result = await client.usage(range.data);

  if (!store.connection(target)) {
    return send(409, { error: 'stale' });
  }

  return result.error ? send(502, { error: result.error }) : send(200, result.value);
}

/**
 * Creates the authenticated loopback service without opening storage until needed.
 *
 * @param token Service token issued by the host.
 * @param directory Private extension data directory.
 *
 * @returns An HTTP server ready to listen.
 */
export function createService(token: string, directory: string): Server {
  const shutdown = new AbortController();
  const operations = new Map<number, Jobs>();
  const exclusive = new Set<number>();
  const catalogs = new Map<number, symbol>();
  const completed = new Map<number, Set<string>>();
  const deniedUntil = new Map<number, number>();

  let opening: Promise<null | ServerStore> | undefined;

  async function open(): Promise<null | ServerStore> {
    try {
      return await openServers(directory);
    } catch {
      opening = undefined;

      return null;
    }
  }

  function edit(store: ServerStore, isSave: boolean, body: unknown, send: Send): void {
    const input = isSave ? serverInput.safeParse(body).data : serverRef.safeParse(body).data;

    if (!input) {
      return send(400, { error: 'invalid-server' });
    }

    const target = 'name' in input ? input.target : input;

    if (target && (exclusive.has(target.id) || operations.get(target.id)?.current()?.status === 'pending')) {
      return send(409, { error: 'busy' });
    }

    const result = 'name' in input ? store.save(input) : (store.remove(input) ? input.id : 'stale');

    if (typeof result !== 'number') {
      return send(409, { error: result });
    }

    operations.delete(result);
    catalogs.delete(result);
    completed.delete(result);
    deniedUntil.delete(result);

    return send(200, { id: result, servers: store.list() });
  }

  async function activity(context: Target, client: Client): Promise<void> {
    const { send, store, target } = context;

    const isSkip = (deniedUntil.get(target.id) ?? 0) > Date.now();
    const result = await client.activity(isSkip);

    if (!store.connection(target)) {
      return send(409, { error: 'stale' });
    }

    if (result.error) {
      return send(502, { error: result.error });
    }

    const issue = result.value.detailError;

    if (!isSkip && (issue === 'unauthorized' || issue === 'forbidden')) {
      deniedUntil.set(target.id, Date.now() + 60_000);
    }

    return send(200, result.value);
  }

  async function inspect(context: Target, client: Client): Promise<void> {
    const { send, store, target } = context;

    const catalog = catalogs.get(target.id);
    const initial = operations.get(target.id)?.current();
    const result = await client.inspect();

    if (!store.connection(target) || catalog !== catalogs.get(target.id)) {
      return send(409, { error: 'stale' });
    }

    if (result.error) {
      return send(502, { error: result.error });
    }

    // A read that raced a completed command can still carry pre-command residency.
    // Keep the pending state until the next read starts after completion.
    const latest = operations.get(target.id)?.current();

    if (latest && initial?.jobId !== latest.jobId && latest.status !== 'pending') {
      return send(409, { error: 'stale' });
    }

    const job = initial?.status === 'pending' ? initial : latest ?? null;

    const view = store.publish(target, result.value);

    return send(200, { ...view, job });
  }

  async function configure(context: Target, connection: Connection, body: unknown, signal?: AbortSignal) {
    const { send, store, target } = context;

    const input = chatEdit.safeParse(body).data;

    if (!input) {
      return send(400, { error: 'rejected' });
    }

    if (operations.get(target.id)?.current()?.status === 'pending') {
      return send(409, { error: 'busy' });
    }

    if (!signal) {
      const saved = store.configure(target, input);

      return saved ? send(200, saved) : send(409, { error: 'stale' });
    }

    exclusive.add(target.id);

    try {
      const result = await createClient(connection, signal).inspect();

      if (result.error) {
        return send(502, { error: result.error });
      }

      const view = store.publish(target, result.value);
      const model = view.models.find((item) => item.id === input.id && item.chat && item.loaded && !item.loading);

      if (!model || view.active !== 0 || (model.settings?.revision ?? 0) !== input.revision) {
        return send(409, { error: 'stale' });
      }

      const verified = await canUseTools(connection, model.id, signal);

      // A cancellation or deadline provides no new evidence about the model.
      if (signal.aborted) {
        return send(504, { error: 'timeout' });
      }

      // A probe updates capability evidence only, never the frame's unsaved draft.
      const current = model.settings ?? { ...input, parameters: {}, visible: true };
      const saved = store.configure(target, current, verified);

      return saved ? send(200, saved) : send(409, { error: 'stale' });
    } finally {
      exclusive.delete(target.id);
    }
  }

  async function reconcileCatalog(context: Target, client: Client, after: Policy) {
    const { store, target } = context;

    // An older inventory read must not republish stale limits or hidden models.
    catalogs.set(target.id, Symbol('catalog'));

    const result = await client.inspect();

    if (result.error) {
      return false;
    }

    const view = store.publish(target, result.value);
    const model = view.models.find((item) => item.id === after.id);

    return Boolean(model && !view.catalogError && model.loaded === after.loaded
      && (after.hidden ? model.hidden === 'restorable' : model.chat));
  }

  async function policy(context: Target, connection: Connection, body: unknown, signal: AbortSignal) {
    const { send, store, target } = context;

    const input = policyRequest.safeParse(body).data;

    if (!input) {
      return send(400, { error: 'rejected' });
    }

    const isWriting = 'before' in input || 'edit' in input;
    const initial = operations.get(target.id)?.current();

    if (initial?.status === 'pending') {
      return send(409, { error: 'busy' });
    }

    if (isWriting) {
      exclusive.add(target.id);
    }

    try {
      // Finish accepted edits and verify the result even if the frame disappears.
      const client = createClient(connection, isWriting ? shutdown.signal : signal);
      const result = await client.policy(input);

      if (!store.connection(target) || initial?.jobId !== operations.get(target.id)?.current()?.jobId) {
        return send(409, { error: 'stale' });
      }

      if ('after' in input && requiresCatalogRefresh(input) && (!result.error || result.error === 'unknown')
        && !await reconcileCatalog(context, client, input.after)) {
        return send(502, { error: 'unknown' });
      }

      return result.error ? send(502, { error: result.error }) : send(200, result.value);
    } finally {
      if (isWriting) {
        exclusive.delete(target.id);
      }
    }
  }

  function completions(id: number, page: LibraryPage | null) {
    if (!page || !('tasks' in page)) {
      return undefined;
    }

    // A poll can include the full task history alongside an active transfer.
    const previous = completed.get(id);
    const current = page.tasks.filter((task) => task.status === 'completed').map((task) => taskKey(task));

    return current.some((key) => !previous?.has(key)) ? new Set(current) : undefined;
  }

  async function refreshLibrary(context: Target, client: Client, removed?: string) {
    const { store, target } = context;

    const marker = Symbol('library');

    catalogs.set(target.id, marker);

    const snapshot = await client.inspect();

    if (catalogs.get(target.id) !== marker || !snapshot.value || snapshot.value.models.some((item) => item.id === removed)) {
      return false;
    }

    const view = store.publish(target, snapshot.value);

    return !view.inventoryError && !view.catalogError;
  }

  async function library(context: Target, connection: Connection, body: unknown, signal: AbortSignal) {
    const { send, store, target } = context;

    const input = libraryRequest.safeParse(body).data;

    if (!input) {
      return send(400, { error: 'rejected' });
    }

    const isWriting = 'download' in input || 'task' in input || 'remove' in input || 'rediscover' in input;
    const initial = operations.get(target.id)?.current();

    if (initial?.status === 'pending') {
      return send(409, { error: 'busy' });
    }

    if (isWriting) {
      exclusive.add(target.id);
    }

    try {
      const lifetime = isWriting ? shutdown.signal : signal;
      const result = await createApi(connection, lifetime).admin.library(input);

      if (!store.connection(target) || initial?.jobId !== operations.get(target.id)?.current()?.jobId) {
        return send(409, { error: 'stale' });
      }

      const finished = completions(target.id, result.value);
      const refresh = 'remove' in input || 'rediscover' in input || finished;

      if (refresh && (!result.error || result.error === 'unknown')) {
        const removed = 'remove' in input ? input.remove.id : undefined;
        const client = createClient(connection, lifetime);

        if (!await refreshLibrary(context, client, removed)) {
          return send(502, { error: 'unknown' });
        }

        if (finished) {
          completed.set(target.id, finished);
        }
      }

      return result.error ? send(502, { error: result.error }) : send(200, result.value);
    } finally {
      if (isWriting) {
        exclusive.delete(target.id);
      }
    }
  }

  function change(context: Target, connection: Connection, body: unknown): void {
    const { send, target } = context;

    const jobs = operations.get(target.id) ?? createJobs();
    const input = command.safeParse(body).data;

    if (!input || input.origin !== connection.origin) {
      return send(400, { error: input ? 'stale' : 'rejected' });
    }

    operations.set(target.id, jobs);

    const client = createClient(connection, shutdown.signal);
    const result = jobs.start(input, () => client.change(input));

    return result ? send(202, result) : send(409, { error: 'busy' });
  }

  function dispatch(
    store: ServerStore,
    path: string,
    route: null | RegExpExecArray,
    body: unknown,
    response: ServerResponse,
    send: Send,
  ): Promise<void> | void {
    if (path === '/servers') {
      return send(200, store.list());
    }

    if (!route) {
      return edit(store, path === '/servers/save', body, send);
    }

    const target = serverRef.safeParse({ id: Number(route[1]), revision: Number(route[2]) }).data;
    const connection = target && store.connection(target);

    if (!target || !connection) {
      return send(409, { error: 'stale' });
    }

    const context = { send, store, target };

    if (exclusive.has(target.id) && POST_ROUTES.has(String(route[3]))) {
      return send(409, { error: 'busy' });
    }

    if (route[3] === 'commands') {
      return change(context, connection, body);
    }

    const closed = new AbortController();

    response.on('close', () => closed.abort());

    const signal = AbortSignal.any([shutdown.signal, closed.signal]);

    if (route[3] === 'library') {
      return library(context, connection, body, signal);
    }

    if (route[3] === 'policy') {
      return policy(context, connection, body, signal);
    }

    if (route[3] === 'chat' || route[3] === 'probe') {
      const deadline = route[3] === 'probe' ? AbortSignal.any([signal, AbortSignal.timeout(17_000)]) : undefined;

      return configure(context, connection, body, deadline);
    }

    const client = createClient(connection, signal);

    if (route[4]) {
      return usage(context, client, route[4]);
    }

    return route[3] === 'activity' ? activity(context, client) : inspect(context, client);
  }

  async function serve(request: IncomingMessage, response: ServerResponse) {
    function send(status: number, payload: unknown) {
      response.writeHead(status, { 'Cache-Control': 'no-store', 'Content-Type': 'application/json' });
      response.end(JSON.stringify(payload));
    }

    if (!token || request.headers.authorization !== `Bearer ${token}`) {
      return send(401, { error: 'unauthorized' });
    }

    const path = String(request.url);
    const route = ROUTE.exec(path);
    const isSave = path === '/servers/save';
    const isRemove = path === '/servers/remove';

    if (path !== '/health' && path !== '/servers' && !isSave && !isRemove && !route) {
      return send(404, { error: 'rejected' });
    }

    const method = isSave || isRemove || (route && POST_ROUTES.has(String(route[3])))
      ? 'POST'
      : 'GET';

    if (request.method !== method) {
      response.setHeader('Allow', method);

      return send(405, { error: 'rejected' });
    }

    if (path === '/health') {
      return send(200, { ready: true });
    }

    const body = method === 'POST' ? await readBody(request) : null;

    opening ??= open();

    const store = await opening;

    return store ? dispatch(store, path, route, body, response, send) : send(503, { error: 'configuration' });
  }

  const server = createServer({ headersTimeout: 8000, requestTimeout: 10_000 }, (request, response) => {
    void serve(request, response).catch(() => {
      response.writeHead(500, { 'Cache-Control': 'no-store', 'Content-Type': 'application/json' });

      response.end(JSON.stringify({ error: request.url?.endsWith('/commands') ? 'unknown' : 'storage' }));
    });
  });

  server.on('close', () => {
    shutdown.abort();
    void opening?.then((store) => store?.close());
  });

  return server;
}

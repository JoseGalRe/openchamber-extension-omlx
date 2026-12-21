import { getServerActivity } from './admin/activity/activity.ts';
import { getUsage } from './admin/usage/usage.ts';
import { health, isLoading } from './default/health/health.ts';
import { listModels, listModelsStatus, modelPath } from './default/models/models.ts';
import { serverStatus, telemetry } from './default/status/status.ts';

import type { Result } from '../client/client.types.ts';
import type { Connection } from '../connection/connection.types.ts';
import type { Command, Problem } from '../models/models.types.ts';
import type { GetEndpoint, OmlxApi } from './api.types.ts';

const MAX_RESPONSE_BYTES = 8_000_000;

async function readJson(response: Response): Promise<unknown> {
  const reader = response.body?.getReader();

  if (!reader) {
    return null;
  }

  const decoder = new TextDecoder();

  let text = '';
  let bytes = 0;

  for (;;) {
    const chunk = await reader.read();

    if (chunk.done) {
      return JSON.parse(text + decoder.decode());
    }

    bytes += chunk.value.byteLength;

    if (bytes > MAX_RESPONSE_BYTES) {
      await reader.cancel();

      return null;
    }

    text += decoder.decode(chunk.value, { stream: true });
  }
}

/**
 * Bind the documented service operations to one stored origin. Callers cannot supply URLs or headers.
 *
 * @param connection Validated origin and optional bearer key.
 * @param signal Request lifetime owned by the service.
 *
 * @returns Typed operations grouped as in the oMLX documentation.
 */
export function createApi(connection: Connection, signal: AbortSignal): OmlxApi {
  async function request(
    path: string,
    method: 'GET' | 'POST',
    requiresKey: boolean,
    deadline: AbortSignal,
  ): Promise<Result<Response>> {
    const headers = new Headers({ accept: 'application/json' });

    if (requiresKey) {
      if (!connection.apiKey) {
        return { error: 'missing-key', value: null };
      }

      headers.set('authorization', `Bearer ${connection.apiKey}`);
    }

    const response = await fetch(connection.origin + path, {
      headers,
      method,
      redirect: 'manual',
      signal: AbortSignal.any([signal, deadline]),
    });

    if (response.ok) {
      return { error: null, value: response };
    }

    if (path === health.path && response.status === 503) {
      const loading = isLoading(await readJson(response));

      return { error: loading ? 'loading' : 'unreachable', value: null };
    }

    await response.body?.cancel();

    if (response.status === 401 || response.status === 403) {
      return { error: response.status === 401 ? 'unauthorized' : 'forbidden', value: null };
    }

    return { error: method === 'POST' && response.status >= 500 ? 'unknown' : 'rejected', value: null };
  }

  function get<T>(endpoint: GetEndpoint<T>) {
    return async (): Promise<Result<T>> => {
      const deadline = AbortSignal.timeout(6000);

      try {
        const response = await request(endpoint.path, 'GET', endpoint.requiresKey, deadline);

        if (response.error) {
          return response;
        }

        const result = endpoint.schema.safeParse(await readJson(response.value));

        return result.success ? { error: null, value: result.data } : { error: 'invalid-data', value: null };
      } catch (error: unknown) {
        if (error instanceof SyntaxError) {
          return { error: 'invalid-data', value: null };
        }

        return { error: deadline.aborted ? 'timeout' : 'unreachable', value: null };
      }
    };
  }

  async function change(id: string, action: Command['action']): Promise<null | Problem> {
    const path = modelPath(id, action);

    if (!path) {
      return 'rejected';
    }

    try {
      const result = await request(path, 'POST', true, AbortSignal.timeout(240_000));

      // A successful HTTP response alone cannot confirm residency. The client reads the inventory again.
      await result.value?.body?.cancel();

      return result.error;
    } catch {
      return 'unknown';
    }
  }

  return {
    admin: {
      getServerActivity: get(getServerActivity),
      getUsage: (range) => get(getUsage(range))(),
    },
    default: {
      health: get(health),
      listModels: get(listModels),
      listModelsStatus: get(listModelsStatus),
      loadModel: (id) => change(id, 'load'),
      serverStatus: get(serverStatus),
      telemetry: get(telemetry),
      unloadModel: (id) => change(id, 'unload'),
    },
  };
}

import { isSimpleId } from '../chat/chat.ts';
import { policyRequest } from '../policy/policy.ts';

import { accelerationBody, isReloadConfirmed } from './admin/acceleration/acceleration.ts';
import { getServerActivity } from './admin/activity/activity.ts';
import { library } from './admin/library/library.ts';
import { benchmarks, listPolicies, policyBody } from './admin/policy/policy.ts';
import { profileFields, profiles, profileWrite, templates } from './admin/profiles/profiles.ts';
import { recommended } from './admin/replacement/replacement.ts';
import { getUsage } from './admin/usage/usage.ts';
import { health, isLoading } from './default/health/health.ts';
import { listModels, listModelsStatus, modelPath } from './default/models/models.ts';
import { serverStatus, telemetry } from './default/status/status.ts';

import type { Result } from '../client/client.types.ts';
import type { Connection } from '../connection/connection.types.ts';
import type { Problem } from '../models/models.types.ts';
import type { PolicyChange, Source, TuningChange } from '../policy/policy.types.ts';
import type { ProfileEdit } from '../profiles/profiles.types.ts';
import type { Lists } from './admin/profiles/profiles.types.ts';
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
    method: 'DELETE' | 'GET' | 'POST' | 'PUT',
    requiresKey: boolean,
    deadline: AbortSignal,
    body?: string,
  ): Promise<Result<Response>> {
    const headers = new Headers({ accept: 'application/json' });

    if (requiresKey) {
      if (!connection.apiKey) {
        return { error: 'missing-key', value: null };
      }

      headers.set('authorization', `Bearer ${connection.apiKey}`);
    }

    if (body) {
      headers.set('content-type', 'application/json');
    }

    const response = await fetch(connection.origin + path, {
      ...(body && { body }),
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

    return { error: method !== 'GET' && response.status >= 500 ? 'unknown' : 'rejected', value: null };
  }

  function get<T>(endpoint: GetEndpoint<T>, body?: string) {
    return async (): Promise<Result<T>> => {
      const deadline = AbortSignal.timeout(/^\/admin\/api\/(?:hf|ms)\//.test(endpoint.path) ? 25_000 : 6000);

      try {
        const response = await request(endpoint.path, body ? 'POST' : 'GET', endpoint.requiresKey, deadline, body);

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

  async function write(
    path: null | string,
    method: 'DELETE' | 'POST' | 'PUT' = 'POST',
    body?: string,
  ): Promise<null | Problem> {
    if (!path) {
      return 'rejected';
    }

    try {
      const deadline = AbortSignal.timeout(path.startsWith('/admin/') ? 6000 : 240_000);
      const result = await request(path, method, true, deadline, body);

      // A successful HTTP response alone cannot confirm residency. The client reads the inventory again.
      await result.value?.body?.cancel();

      return result.error;
    } catch {
      return 'unknown';
    }
  }

  function replaceSettings(id: string, source: Source) {
    const action = source === 'reset' ? 'reset' : 'recipe';
    const path = isSimpleId(id) && id.length <= 512 ? `/admin/api/models/${encodeURIComponent(id)}/settings/${action}` : null;

    return write(path, 'POST', source === 'reset' ? undefined : JSON.stringify({ recipe: source.recipe }));
  }

  function updatePolicy(change: PolicyChange) {
    const { id } = change.before;

    const path = policyRequest.safeParse(change).success ? `/admin/api/models/${encodeURIComponent(id)}/settings` : null;

    return write(path, 'PUT', policyBody(change));
  }

  async function updateAcceleration(change: TuningChange, paths: Map<string, string>): Promise<null | Problem> {
    const body = accelerationBody(change, paths);

    if (!body || !policyRequest.safeParse(change).success) {
      return 'rejected';
    }

    const path = `/admin/api/models/${encodeURIComponent(change.before.id)}/settings`;

    try {
      // Pinned models may be loaded synchronously as part of the PUT.
      const result = await request(path, 'PUT', true, AbortSignal.timeout(240_000), body);

      if (result.error) {
        return result.error;
      }

      return isReloadConfirmed(change.before, await readJson(result.value)) ? null : 'unknown';
    } catch {
      return 'unknown';
    }
  }

  async function listProfiles(id: string): Promise<Result<Lists>> {
    const [local, shared, fields] = await Promise.all([get(profiles(id))(), get(templates)(), get(profileFields)()]);

    if (local.error) {
      return local;
    }

    if (shared.error) {
      return shared;
    }

    if (fields.error) {
      return fields;
    }

    return { error: null, value: { compatible: fields.value, profile: local.value, template: shared.value } };
  }

  function updateProfile(id: string, edit: ProfileEdit) {
    const operation = profileWrite(id, edit);

    return write(operation?.path ?? null, operation?.method, operation?.body);
  }

  return {
    admin: {
      benchmarks: () => Promise.all(benchmarks.map((endpoint) => get(endpoint)())),
      getServerActivity: get(getServerActivity),
      getUsage: (range) => get(getUsage(range))(),
      library: (input) => library({ get, write }, input),
      listPolicies: get(listPolicies),
      listProfiles,
      recommended: (id) => get(recommended(id))(),
      replaceSettings,
      updateAcceleration,
      updatePolicy,
      updateProfile,
    },
    default: {
      health: get(health),
      listModels: get(listModels),
      listModelsStatus: get(listModelsStatus),
      loadModel: (id) => write(modelPath(id, 'load')),
      serverStatus: get(serverStatus),
      telemetry: get(telemetry),
      unloadModel: (id) => write(modelPath(id, 'unload')),
    },
  };
}

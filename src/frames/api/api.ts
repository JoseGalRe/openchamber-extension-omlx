import * as z from 'zod/mini';

import { activity } from 'omlx/activity/activity.ts';
import { chatSettings } from 'omlx/generation/generation.ts';
import { libraryPage } from 'omlx/library/library.ts';
import { job, problems, snapshot } from 'omlx/models/models.ts';
import { policy } from 'omlx/policy/policy.ts';
import { serverList } from 'omlx/servers/servers.ts';
import { usage } from 'omlx/usage/usage.ts';

import type { Api, ServiceHost } from './api.types.ts';
import type { Result } from 'omlx/client/client.types.ts';
import type { ChatEdit } from 'omlx/generation/generation.types.ts';
import type { Command } from 'omlx/models/models.types.ts';
import type { ServerInput, ServerRef } from 'omlx/servers/servers.types.ts';
import type { GuestRequest } from '@openchamber/sdk';

const saved = z.strictObject({ id: z.int().check(z.positive()), servers: serverList });

/**
 * Validates local service responses before displaying them.
 *
 * @param host Frame service bridge.
 *
 * @returns The frame API bound to the host.
 */
export function createApi(host: ServiceHost): Api {
  async function call<T>(request: GuestRequest, schema: z.ZodMiniType<T>): Promise<Result<T>> {
    try {
      const { body, status } = await host.serviceRequest(request);

      const data: unknown = JSON.parse(body);

      if (status < 200 || status >= 300) {
        const failure = z.object({ error: problems }).safeParse(data);

        return { error: failure.data?.error ?? 'unknown', value: null };
      }

      const result = schema.safeParse(data);

      if (result.success) {
        return { error: null, value: result.data };
      }

      return { error: request.method === 'POST' ? 'unknown' : 'invalid-data', value: null };
    } catch {
      return { error: request.method === 'POST' ? 'unknown' : 'host', value: null };
    }
  }

  return {
    activity: ({ id, revision }: ServerRef) => {
      return call({ method: 'GET', path: `/servers/${id}/${revision}/activity` }, activity);
    },
    change: ({ id, revision }: ServerRef, input: Command) => {
      return call({
        body: JSON.stringify(input),
        method: 'POST',
        path: `/servers/${id}/${revision}/commands`,
      }, job);
    },
    configure: ({ id, revision }: ServerRef, edit: ChatEdit, action: 'chat' | 'probe') => {
      return call({
        body: JSON.stringify(edit),
        method: 'POST',
        path: `/servers/${id}/${revision}/${action}`,
      }, chatSettings);
    },
    inspect: ({ id, revision }: ServerRef) => {
      return call({ method: 'GET', path: `/servers/${id}/${revision}/snapshot` }, snapshot);
    },
    library: ({ id, revision }, input) => {
      return call({
        body: JSON.stringify(input),
        method: 'POST',
        path: `/servers/${id}/${revision}/library`,
      }, libraryPage);
    },
    list: () => {
      return call({ method: 'GET', path: '/servers' }, serverList);
    },
    policy: ({ id, revision }, input) => {
      return call({
        body: JSON.stringify(input),
        method: 'POST',
        path: `/servers/${id}/${revision}/policy`,
      }, policy);
    },
    remove: (target: ServerRef) => {
      return call({ body: JSON.stringify(target), method: 'POST', path: '/servers/remove' }, saved);
    },
    save: (input: ServerInput) => {
      return call({ body: JSON.stringify(input), method: 'POST', path: '/servers/save' }, saved);
    },
    usage: ({ id, revision }, range) => {
      return call({ method: 'GET', path: `/servers/${id}/${revision}/usage/${range}` }, usage);
    },
  };
}

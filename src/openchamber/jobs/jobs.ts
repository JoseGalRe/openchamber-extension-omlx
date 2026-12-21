import { randomUUID } from 'node:crypto';

import type { Jobs } from './jobs.types.ts';
import type { Command, Job, Problem } from 'omlx/models/models.types.ts';

/**
 * Tracks one in-flight command per server.
 *
 * @returns Server-local operation state.
 */
export function createJobs(): Jobs {
  let latest: Job | null = null;

  function start(command: Command, run: () => Promise<null | Problem>): Job | null {
    if (latest?.status === 'pending') {
      return null;
    }

    const pending: Job = { command, error: null, jobId: randomUUID(), status: 'pending' };

    latest = pending;

    async function complete(): Promise<void> {
      try {
        const error = await run();

        latest = { ...pending, error, status: error ? 'failed' : 'done' };
      } catch {
        latest = { ...pending, error: 'unknown', status: 'failed' };
      }
    }

    void complete();

    return pending;
  }

  return { current: () => latest, start };
}

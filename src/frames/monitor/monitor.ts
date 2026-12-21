import { createEffect, createMemo, createSignal } from 'solid-js';

import type { ActivityReader, Monitor, Point, Sample } from './monitor.types.ts';
import type { Activity } from 'omlx/activity/activity.types.ts';
import type { Problem } from 'omlx/models/models.types.ts';
import type { ServerInfo } from 'omlx/servers/servers.types.ts';

export const HISTORY_MS = 60_000;

function outputSpeed(data: Activity): null | number {
  if (data.detailError) {
    return null;
  }

  let speed = 0;
  let active = 0;

  for (const item of data.models) {
    active += item.active;

    if (!item.generating) {
      continue;
    }

    if (item.speed === null) {
      return null;
    }

    speed += item.speed;
  }

  // Status and administrative detail are separate reads. A missing request is not an idle sample.
  return active < data.active ? null : speed;
}

/**
 * Polls the selected server while its frame is visible.
 *
 * @param read Frame activity reader.
 * @param target Current connection, or undefined to pause.
 *
 * @returns Reactive samples and failures.
 */
export function createActivity(read: ActivityReader, target: () => ServerInfo | undefined): Monitor {
  const [sample, setSample] = createSignal<Sample>();
  const [issue, setIssue] = createSignal<null | Problem>(null);

  createEffect(createMemo(target), (server) => {
    setSample(undefined);
    setIssue(null);

    if (!server?.hasKey) {
      return undefined;
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    let isStopped = false;
    let isReading = false;
    let history: Point[] = [];

    const isPaused = () => isStopped || document.hidden;
    const current = server;

    async function poll() {
      if (isReading || isPaused()) {
        return;
      }

      isReading = true;

      const result = await read(current, isPaused);

      isReading = false;

      if (!result || isPaused()) {
        return;
      }

      setIssue(result.error);

      if (result.error) {
        history = [];
        setSample(undefined);

        if (['host', 'invalid-data', 'loading', 'timeout', 'unreachable'].includes(result.error)) {
          timer = setTimeout(poll, 10_000);
        }

        return;
      }

      const data = result.value;
      const at = Date.now();
      const speed = outputSpeed(data);

      history = speed === null ? [] : [...history.filter((point) => at - point.at < HISTORY_MS), { at, speed }];

      setSample({ ...data, history });
      timer = setTimeout(poll, data.active || data.waiting || data.loading ? 1000 : 5000);
    }

    function visibility() {
      clearTimeout(timer);

      if (document.hidden) {
        history = [];
        setSample(undefined);
      } else {
        void poll();
      }
    }

    document.addEventListener('visibilitychange', visibility);
    void poll();

    return () => {
      isStopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', visibility);
    };
  });

  return { issue, sample };
}

import { createEffect, createSignal, For, onCleanup, onSettled, Show, untrack } from 'solid-js';

import { createApi } from '../api/api.ts';
import { SpeedTrace, Summary } from '../components/activity/activity.tsx';
import { IconButton } from '../components/icon-button/icon-button.tsx';
import { OpenPanelIcon } from '../components/open-panel-icon/open-panel-icon.tsx';
import { RefreshIcon } from '../components/refresh-icon/refresh-icon.tsx';
import { createLocale, Locale } from '../locale/locale.ts';
import { createActivity } from '../monitor/monitor.ts';

import type { ActivityReader } from '../monitor/monitor.types.ts';
import type { StatusProps } from './status.types.ts';
import type { Problem } from 'omlx/models/models.types.ts';
import type { ServerInfo } from 'omlx/servers/servers.types.ts';
import type { GuestStatusControl, GuestStatusControlEvent } from '@openchamber/sdk';
import type { JSX } from '@solidjs/web';

const MAX_CONCURRENT_READS = 4;

/**
 * Monitors saved servers independently of the panel's inventory and operations.
 *
 * @param props The frame's host bridge.
 *
 * @returns A localized status section.
 */
export function StatusSection(props: StatusProps): JSX.Element {
  const host = untrack(() => props.host);
  const locale = createLocale(host);
  const api = createApi(host);

  const { t } = locale;

  const [servers, setServers] = createSignal<ServerInfo[]>([]);
  const [reading, setReading] = createSignal(true);
  const [error, setError] = createSignal<null | Problem>(null);
  const [openFailed, setOpenFailed] = createSignal(false);
  const [directory, setDirectory] = createSignal<null | string>();
  const [inHeader, setInHeader] = createSignal(false);

  const waiting: (() => void)[] = [];

  let available = MAX_CONCURRENT_READS;
  let height = 0;
  let isDisposed = false;
  let isListing = false;
  let stopDirectory: (() => void) | undefined;
  let stopControls: (() => void) | undefined;

  const read: ActivityReader = async (server, isPaused) => {
    if (available > 0) {
      available--;
    } else {
      await new Promise<void>((resolve) => {
        waiting.push(resolve);
      });
    }

    try {
      return isPaused() ? undefined : await api.activity(server);
    } finally {
      // Hand the slot directly to the oldest waiter so busy servers cannot starve idle ones.
      const next = waiting.shift();

      if (next) {
        next();
      } else {
        available++;
      }
    }
  };

  async function reload(): Promise<void> {
    if (isListing) {
      return;
    }

    isListing = true;
    setReading(true);

    const result = await api.list();

    isListing = false;

    if (isDisposed) {
      return;
    }

    setServers(result.value ?? []);
    setError(result.error);
    setReading(false);
  }

  async function openPanel(): Promise<void> {
    setOpenFailed(false);

    try {
      await host.openSurface('plugin:omlx');
    } catch {
      setOpenFailed(true);
    }
  }

  function activate(event: GuestStatusControlEvent) {
    if (event.id === 'refresh') {
      void reload();
    } else if (event.id === 'open-panel') {
      void openPanel();
    }
  }

  // OpenChamber retires the header on a directory change. The SDK delivers the first directory
  // (including null) after the handshake and rejects publication on hosts without status controls.
  createEffect((): GuestStatusControl[] | undefined => {
    if (directory() === undefined) {
      return undefined;
    }

    return [
      { disabled: reading(), id: 'refresh', kind: 'button', label: '↻' },
      { id: 'open-panel', kind: 'button', label: '↗' },
    ];
  }, (controls) => {
    if (!controls) {
      return undefined;
    }

    let isCurrent = true;

    function published(accepted: boolean) {
      if (isCurrent) {
        setInHeader(accepted);
      }
    }

    void host.setStatusControls(controls).then(() => published(true)).catch(() => published(false));

    return () => {
      isCurrent = false;
    };
  });

  const observer = new ResizeObserver(() => {
    const next = Math.ceil(document.body.getBoundingClientRect().height);

    if (next === height) {
      return;
    }

    height = next;

    void host.setHeight(next).catch(() => {
      // Keep the initial frame scrollable and retry on the next resize.
      height = 0;
    });
  });

  onSettled(() => {
    stopControls = host.onStatusControl(activate);
    stopDirectory = host.onDirectory(setDirectory);
    observer.observe(document.body);
    void reload();
  });

  onCleanup(() => {
    isDisposed = true;
    stopDirectory?.();
    stopControls?.();
    observer.disconnect();
  });

  function serverSummary(server: ServerInfo) {
    const monitor = createActivity(read, () => server);

    return (
      <div aria-label={`${server.name} · ${server.origin}`} class="card server-summary" role="group">
        <strong class="server-heading truncate" title={server.origin}>{server.name}</strong>

        <Show
          fallback={(
            <>
              <SpeedTrace compact sample={undefined} />

              <Show
                fallback={<p class="compact muted" role="status">{server.hasKey ? t('common.reading') : t('error.missing-key')}</p>}
                when={monitor.issue()}>
                {(issue) => <p class="compact error-text" role="alert">{t(`error.${issue()}`)}</p>}
              </Show>
            </>
          )}
          when={monitor.sample()}>
          {(sample) => <Summary compact sample={sample()} />}
        </Show>
      </div>
    );
  }

  return (
    <Locale value={locale}>
      <div class="work-status">
        <Show when={!inHeader()}>
          <div class="row-start status-actions">
            <IconButton
              disabled={reading()}
              label={t('common.refresh')}
              onClick={() => void reload()}
              turning={reading()}>
              <RefreshIcon />
            </IconButton>

            <IconButton label={t('common.open-panel')} onClick={() => void openPanel()}>
              <OpenPanelIcon />
            </IconButton>
          </div>
        </Show>

        <Show
          fallback={(
            <For
              each={servers()}
              fallback={(
                <p class="compact muted" role="status">
                  {reading() ? t('common.reading') : t('activity.configure')}
                </p>
              )}>
              {serverSummary}
            </For>
          )}
          when={error()}>
          {(issue) => <p class="compact error-text" role="alert">{t(`error.${issue()}`)}</p>}
        </Show>

        <Show when={openFailed()}><p role="alert">{t('links.open-failed')}</p></Show>
      </div>
    </Locale>
  );
}

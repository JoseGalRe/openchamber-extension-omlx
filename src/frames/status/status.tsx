import { createEffect, createSignal, For, onCleanup, onSettled, Show, untrack } from 'solid-js';

import { createApi } from '../api/api.ts';
import { activityState, rate, SpeedTrace, Summary } from '../components/activity/activity.tsx';
import { Button } from '../components/button/button.tsx';
import { ChevronIcon } from '../components/chevron-icon/chevron-icon.tsx';
import { IconButton } from '../components/icon-button/icon-button.tsx';
import { RefreshIcon } from '../components/refresh-icon/refresh-icon.tsx';
import { createLocale, Locale } from '../locale/locale.ts';
import { createActivity, createActivityReader } from '../monitor/monitor.ts';
import { createSectionPreferences } from '../sections/sections.ts';
import { serverLink } from '../server-link/server-link.ts';

import type { StatusProps } from './status.types.ts';
import type { Problem } from 'omlx/models/models.types.ts';
import type { ServerInfo } from 'omlx/servers/servers.types.ts';
import type { GuestStatusControl, GuestStatusControlEvent } from '@openchamber/sdk';
import type { JSX } from '@solidjs/web';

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
  const sections = createSectionPreferences(() => props.storage);

  const { t } = locale;

  const [servers, setServers] = createSignal<ServerInfo[]>([]);
  const [reading, setReading] = createSignal(true);
  const [error, setError] = createSignal<null | Problem>(null);
  const [openFailed, setOpenFailed] = createSignal(false);
  const [directory, setDirectory] = createSignal<null | string>();
  const [inHeader, setInHeader] = createSignal(false);

  const read = createActivityReader(api.activity);

  let height = 0;
  let isDisposed = false;
  let isListing = false;
  let stopDirectory: (() => void) | undefined;
  let stopControls: (() => void) | undefined;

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

  async function openPanel(server?: ServerInfo): Promise<void> {
    setOpenFailed(false);

    try {
      if (server) {
        await host.openSurface('plugin:omlx', { item: serverLink(server) });
      } else {
        await host.openSurface('plugin:omlx');
      }
    } catch {
      setOpenFailed(true);
    }
  }

  function activate(event: GuestStatusControlEvent) {
    if (event.id === 'refresh') {
      void reload();
    }
  }

  // OpenChamber retires the header on a directory change. The SDK delivers the first directory
  // (including null) after the handshake and rejects publication on hosts without status controls.
  createEffect((): GuestStatusControl[] | undefined => {
    return directory() === undefined ? undefined : [{ disabled: reading(), id: 'refresh', kind: 'button', label: '↻' }];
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
    const id = `status.${server.id}`;
    const isCollapsed = () => sections.get(id) ?? false;

    sections.load(id);

    function state(): string {
      const sample = monitor.sample();

      if (sample) {
        return t(activityState(sample));
      }

      if (!server.hasKey) {
        return t('settings.public');
      }

      return t(monitor.issue() ? 'activity.no-data' : 'common.reading');
    }

    return (
      <div aria-label={`${server.name} · ${server.origin}`} class="card server-summary" role="group">
        <div class="server-heading">
          <button
            aria-expanded={isCollapsed() ? 'false' : 'true'}
            class="section-toggle"
            onClick={() => sections.set(id, !isCollapsed())}
            type="button">
            <ChevronIcon />

            <strong class="truncate" title={server.origin}>{server.name}</strong>
          </button>

          <Show when={isCollapsed()}>
            <span class="server-brief compact num">
              <span class={monitor.sample()?.active ? 'success-text' : 'muted'}>{state()}</span>

              <strong>{rate(monitor.sample()?.history.at(-1)?.speed ?? null, locale.language)}</strong>
            </span>
          </Show>
        </div>

        <button
          aria-label={t('common.open-server', { name: server.name, origin: server.origin })}
          class="server-open"
          onClick={() => void openPanel(server)}
          type="button"
        />

        <Show when={!isCollapsed()}>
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
          </div>
        </Show>

        <Show
          fallback={(
            <For
              each={servers()}
              fallback={(
                <>
                  <p class="compact muted" role="status">
                    {reading() ? t('common.reading') : t('activity.configure')}
                  </p>

                  <Show when={!reading()}>
                    <Button label={t('common.open-panel')} onClick={() => void openPanel()} />
                  </Show>
                </>
              )}>
              {serverSummary}
            </For>
          )}
          when={error()}>
          {(issue) => <p class="compact error-text" role="alert">{t(`error.${issue()}`)}</p>}
        </Show>

        <Show when={openFailed()}><p role="alert">{t('common.panel-failed')}</p></Show>

        <Show when={sections.failed()}><p role="alert">{t('common.preferences')}</p></Show>
      </div>
    </Locale>
  );
}

import { createMemo, createSignal, onCleanup, onSettled, Show, untrack } from 'solid-js';

import { requiresCatalogRefresh } from 'omlx/policy/policy.ts';

import { createApi } from '../api/api.ts';
import { SpeedTrace } from '../components/activity/activity.tsx';
import { Button } from '../components/button/button.tsx';
import { IconButton } from '../components/icon-button/icon-button.tsx';
import { RefreshIcon } from '../components/refresh-icon/refresh-icon.tsx';
import { Tabs } from '../components/tabs/tabs.tsx';
import { createLocale, Locale } from '../locale/locale.ts';
import { createActivity } from '../monitor/monitor.ts';
import { createSectionPreferences, Sections } from '../sections/sections.ts';
import { readServerLink } from '../server-link/server-link.ts';

import { LibraryTab } from './tabs/library/library.tsx';
import { ModelsTab } from './tabs/models/models.tsx';
import { ServerTab } from './tabs/server/server.tsx';
import { SettingsTab } from './tabs/settings/settings.tsx';
import { UsageTab } from './tabs/usage/usage.tsx';

import type { PanelProps } from './panel.types.ts';
import type { Result } from 'omlx/client/client.types.ts';
import type { ChatEdit } from 'omlx/generation/generation.types.ts';
import type { Command, Job, Problem, Snapshot } from 'omlx/models/models.types.ts';
import type { Policy, PolicyRequest } from 'omlx/policy/policy.types.ts';
import type { ServerInfo, ServerInput, ServerRef } from 'omlx/servers/servers.types.ts';
import type { GuestItem } from '@openchamber/sdk';
import type { JSX } from '@solidjs/web';

/**
 * Hosts the model inventory, server diagnostics and connection editor.
 *
 * @param props Panel bridge and optional device storage.
 *
 * @returns The localized panel or full page.
 */
export function Panel(props: PanelProps): JSX.Element {
  const host = untrack(() => props.host);

  const api = createApi(host);
  const sections = createSectionPreferences(() => props.storage);
  const locale = createLocale(host);

  const { t } = locale;

  const [tab, setTab] = createSignal('models');
  const [servers, setServers] = createSignal<ServerInfo[]>([]);
  const [selected, setSelected] = createSignal<ServerInfo>();
  const [listError, setListError] = createSignal<null | Problem>(null);
  const [listing, setListing] = createSignal(false);
  const [saving, setSaving] = createSignal(false);
  const [view, setView] = createSignal<Snapshot>();
  const [staleList, setStaleList] = createSignal(false);
  const [updated, setUpdated] = createSignal<Date>();
  const [error, setError] = createSignal<null | Problem>(null);
  const [operation, setOperation] = createSignal<Job | null>(null);
  const [changeError, setChangeError] = createSignal<null | Problem>(null);
  const [reading, setReading] = createSignal(false);
  const [sending, setSending] = createSignal(false);
  const [missingTarget, setMissingTarget] = createSignal(false);

  const isPending = () => operation()?.status === 'pending';
  const isBusy = () => reading() || listing() || sending() || saving() || isPending();

  const problem = createMemo(() => {
    return error() ?? view()?.inventoryError ?? view()?.statusError ?? view()?.catalogError;
  });

  const monitor = createActivity(api.activity, () => {
    if (listing() || listError()) {
      return undefined;
    }

    return tab() === 'models' && view() && !error() && !view()?.inventoryError
      && !view()?.statusError && !reading() && !isPending()
      ? selected()
      : undefined;
  });

  let timer: ReturnType<typeof setTimeout> | undefined;
  let isDisposed = false;
  let stopItems: (() => void) | undefined;
  let requested: ServerRef | undefined;

  // Solid batches signal updates. A second click can arrive before disabled controls render.
  let isWriting = false;
  let isReloading = false;
  let sequence = 0;

  function schedule(job: Job | null) {
    clearTimeout(timer);

    const server = selected();

    if (server && !isDisposed && !document.hidden && job?.status === 'pending') {
      timer = setTimeout(() => void refresh(server), 2000);
    }
  }

  function select(server: ServerInfo | undefined) {
    const previous = selected();

    clearTimeout(timer);
    sequence++;

    setReading(false);
    setMissingTarget(false);
    setSelected(server);
    setChangeError(null);

    if (server?.id !== previous?.id || server?.revision !== previous?.revision) {
      setView(undefined);
      setStaleList(false);
      setError(null);
      setOperation(null);
      setUpdated(undefined);
    }

    if (server) {
      void refresh(server);
    } else {
      setTab('settings');
    }
  }

  async function reload() {
    if (isWriting || isReloading) {
      return;
    }

    isReloading = true;
    clearTimeout(timer);
    setListing(true);

    const result = await api.list();

    isReloading = false;

    if (isDisposed) {
      return;
    }

    setListing(false);
    setListError(result.error);

    if (result.error) {
      setError(result.error);

      return;
    }

    setServers(result.value);

    if (requested) {
      const target = requested;
      const match = result.value.find((server) => server.id === target.id && server.revision === target.revision);

      requested = undefined;
      select(match);
      setMissingTarget(!match);
      setTab(match ? 'models' : 'settings');

      return;
    }

    select(result.value.find((server) => server.id === selected()?.id) ?? result.value[0]);
  }

  function finishWrite() {
    isWriting = false;

    // A card click during a write must not change the target of its completion handlers.
    if (requested && !isDisposed) {
      void reload();
    }
  }

  async function submit(input: ServerInput | ServerRef): Promise<null | Problem> {
    if (isWriting || listing()) {
      return 'busy';
    }

    isWriting = true;
    setSaving(true);

    const result = 'name' in input ? await api.save(input) : await api.remove(input);

    finishWrite();

    if (isDisposed) {
      return null;
    }

    setSaving(false);

    if (result.error) {
      schedule(operation());

      return result.error;
    }

    const { id, servers: next } = result.value;

    const activeId = 'name' in input ? id : selected()?.id;

    setServers(next);
    setListError(null);
    select(next.find((server) => server.id === activeId) ?? next[0]);

    if ('name' in input) {
      setTab('models');
    }

    return null;
  }

  async function refresh(server: ServerInfo) {
    clearTimeout(timer);

    const serial = ++sequence;

    setReading(true);

    const result = await api.inspect(server);

    if (isDisposed || serial !== sequence) {
      return;
    }

    setReading(false);
    setError(result.error);

    if (result.error) {
      return;
    }

    const current = result.value;

    if (current.origin !== server.origin) {
      setError('stale');

      return;
    }

    const previous = operation();

    if (isPending() && previous?.jobId !== current.job?.jobId) {
      setChangeError('unknown');
    }

    const last = view();

    const retain = current.inventoryError && last?.origin === current.origin
      && last.models.length > 0 && ['invalid-data', 'timeout', 'unreachable'].includes(current.inventoryError);

    setOperation(current.job);
    setStaleList(Boolean(retain));
    setView(retain ? { ...current, models: last.models } : current);

    if (!retain) {
      setUpdated(new Date());
    }

    schedule(current.job);
  }

  async function change(input: Command) {
    const server = selected();

    if (isWriting || !server || reading() || isPending() || error() || listing()) {
      return;
    }

    isWriting = true;
    setSending(true);
    setChangeError(null);
    setOperation(null);

    const result = await api.change(server, input);

    finishWrite();

    if (isDisposed) {
      return;
    }

    setSending(false);
    setOperation(result.value);
    setChangeError(result.error);
    await refresh(server);
  }

  async function configure(input: ChatEdit, action: 'chat' | 'probe'): Promise<null | Problem> {
    const server = selected();
    const current = view();

    if (isWriting || isReloading || !server || !current || reading() || listing() || isPending() || problem()) {
      return 'busy';
    }

    isWriting = true;
    setSaving(true);

    const result = await api.configure(server, input, action);

    finishWrite();

    if (isDisposed) {
      return null;
    }

    setSaving(false);

    if (result.error) {
      return result.error;
    }

    const settings = result.value;

    if (settings.id !== input.id || settings.revision !== input.revision + 1) {
      return 'unknown';
    }

    setView({
      ...current,
      models: current.models.map((model) => model.id === input.id ? { ...model, settings } : model),
    });

    return null;
  }

  async function policy(input: PolicyRequest): Promise<Result<Policy>> {
    const server = selected();
    const current = view();

    if (!server || !current || isWriting || isReloading || isBusy() || problem()) {
      return { error: 'busy', value: null };
    }

    if ('id' in input && !('edit' in input)) {
      return api.policy(server, input);
    }

    isWriting = true;
    setSaving(true);

    const result = await api.policy(server, input);

    finishWrite();

    if (!isDisposed) {
      setSaving(false);

      if ('tuning' in input || requiresCatalogRefresh(input)) {
        // An uncertain write can still have changed residency or the catalog.
        await refresh(server);
      } else if (result.value) {
        const { defaultModel, id, library, pinned } = result.value;

        const isApplied = 'edit' in input && input.edit.action === 'apply';
        const updates = isApplied ? { output: library?.sampling.max_tokens, pinned } : { pinned };

        setView({
          ...current,
          defaultModel,
          models: current.models.map((model) => model.id === id ? { ...model, ...updates } : model),
        });
      }
    }

    return result;
  }

  function visibility() {
    const server = selected();

    if (document.hidden) {
      clearTimeout(timer);
    } else if (server && isPending() && !reading() && !listing() && !saving()) {
      void refresh(server);
    }
  }

  function openServer(item: GuestItem | null) {
    const target = readServerLink(item);

    if (!target) {
      return;
    }

    requested = target;
    void reload();
  }

  onSettled(() => {
    document.addEventListener('visibilitychange', visibility);
    void reload();
    stopItems = host.onItem(openServer);
  });

  onCleanup(() => {
    isDisposed = true;
    stopItems?.();
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', visibility);
  });

  return (
    <Locale value={locale}>
      <Sections value={sections}>
        <div class="panel-shell">
          <header class="panel-header">
            <Tabs
              activeId={tab()}
              items={[
                { id: 'models', label: t('common.models') },
                { id: 'library', label: t('library.title') },
                { id: 'server', label: t('common.server') },
                { id: 'usage', label: t('usage.title') },
                { id: 'settings', label: t('settings.title') },
              ]}
              onChange={(id) => {
                if (!saving()) {
                  setTab(id);
                }
              }}
            />

            <IconButton
              disabled={reading() || listing() || sending() || saving()}
              label={t('common.refresh')}
              onClick={() => void reload()}
              turning={reading() || listing()}>
              <RefreshIcon />
            </IconButton>
          </header>

          <div class="tab-page">
            <Show when={missingTarget()}><p class="outcome error-text" role="alert">{t('error.stale')}</p></Show>

            <Show when={tab() === 'settings' || tab() === 'usage' ? listError() : problem()}>
              {(issue) => <p class="outcome error-text" role="alert">{t(`error.${issue()}`)}</p>}
            </Show>

            <Show when={sections.failed()}><p class="outcome" role="alert">{t('common.preferences')}</p></Show>

            <Show when={!selected() && listing()}><p role="status">{t('settings.opening')}</p></Show>

            <Show when={tab() === 'settings' && !listError() && (selected() || !listing())}>
              <SettingsTab
                active={selected()?.id}
                busy={saving() || sending() || listing()}
                select={select}
                servers={servers()}
                submit={submit}
              />
            </Show>

            <Show when={!selected() && !listing() && !listError() && tab() !== 'settings'}>
              <Button label={t('settings.new')} onClick={() => setTab('settings')} />
            </Show>

            <Show when={tab() === 'usage' && !listError() && selected()}>
              {(server) => <UsageTab api={api} initialId={server().id} servers={servers()} />}
            </Show>

            <Show when={tab() === 'models' || tab() === 'server' || tab() === 'library'}>
              <Show when={selected()}>
                {(server) => (
                  <div class="row">
                    <div class="row-start">
                      <strong>{server().name}</strong>

                      <span class="muted compact">{`oMLX ${view()?.version ?? ''}`}</span>
                    </div>

                    <Show when={view() && !error()}>
                      <span class="row-start compact success-text">
                        <span class="dot" data-tone="success" />

                        {t('server.online')}
                      </span>
                    </Show>
                  </div>
                )}
              </Show>

              <Show when={(error() || staleList()) && view()}><p class="outcome muted">{t('common.stale')}</p></Show>

              <Show when={tab() === 'library' && !error() && !listing() && selected()}>
                {(server) => (
                  <LibraryTab api={api} changed={() => void refresh(server())} server={server()} />
                )}
              </Show>

              <Show when={tab() !== 'library' && (changeError() ?? operation()?.error)}>
                {(issue) => <p class="outcome error-text" role="alert">{t(`error.${issue()}`)}</p>}
              </Show>

              <Show when={tab() !== 'library' && !changeError() && operation()}>
                {(job) => (
                  <Show when={!job().error}>
                    <p class="outcome" role="status">
                      {t(job().status === 'pending' ? 'models.pending' : `models.done-${job().command.action}`, { id: job().command.id })}
                    </p>
                  </Show>
                )}
              </Show>

              <Show when={!view() && reading()}><p role="status">{t('common.reading')}</p></Show>

              <Show when={tab() === 'models' && selected() && (!view() || (view()?.inventoryError && !staleList()))}>
                <SpeedTrace sample={undefined} />
              </Show>

              <Show when={view()}>
                {(data) => (
                  <>
                    <Show
                      fallback={(
                        <Show when={tab() === 'models'}>
                          <Show
                            fallback={(
                              <p class="outcome">
                                {t('models.resident')}

                                {': '}

                                {t('models.count', { loaded: data().loaded, total: data().total })}
                              </p>
                            )}
                            when={!data().inventoryError || staleList()}>
                            <Show when={monitor.issue()}>{(issue) => <p class="outcome error-text">{t(`error.${issue()}`)}</p>}</Show>

                            <Show when={selected()}>
                              {(server) => (
                                <ModelsTab
                                  busy={isBusy() || Boolean(problem())}
                                  change={(input) => void change(input)}
                                  configure={configure}
                                  disabled={isBusy() || Boolean(monitor.issue() || error())}
                                  policy={policy}
                                  sample={monitor.sample()}
                                  server={server()}
                                  view={data()}
                                />
                              )}
                            </Show>
                          </Show>
                        </Show>
                      )}
                      when={tab() === 'server'}>
                      <ServerTab stale={Boolean(error())} view={data()} />
                    </Show>

                    <footer class="tab-footnote num">
                      <span>{tab() === 'server' ? t('server.local') : `oMLX · ${data().origin.replace(/^https?:\/\//, '')}`}</span>

                      <Show when={updated()}>
                        {(at) => (
                          <span>
                            {t('common.updated', { time: at().toLocaleTimeString(locale.language, { timeStyle: 'short' }) })}
                          </span>
                        )}
                      </Show>
                    </footer>
                  </>
                )}
              </Show>
            </Show>
          </div>
        </div>
      </Sections>
    </Locale>
  );
}

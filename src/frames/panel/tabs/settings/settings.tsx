import { createSignal, For, Show, untrack, useContext } from 'solid-js';

import { Badge } from 'frames/components/badge/badge.tsx';
import { Button } from 'frames/components/button/button.tsx';
import { ConfirmRow } from 'frames/components/confirm-row/confirm-row.tsx';
import { IconButton } from 'frames/components/icon-button/icon-button.tsx';
import { TextField } from 'frames/components/text-field/text-field.tsx';
import { Locale } from 'frames/locale/locale.ts';
import { normalizeOrigin, serverInput } from 'omlx/servers/servers.ts';

import type { Editing, EditorProps, SettingsProps } from './settings.types.ts';
import type { Problem } from 'omlx/models/models.types.ts';
import type { ServerInfo } from 'omlx/servers/servers.types.ts';
import type { JSX } from '@solidjs/web';

function Editor(props: EditorProps) {
  const { t } = useContext(Locale);

  const server = untrack(() => props.server);

  const [name, setName] = createSignal(server?.name ?? '');
  const [address, setAddress] = createSignal(server?.origin ?? '');
  const [consent, setConsent] = createSignal(server?.origin.startsWith('http:') ?? false);
  const [clear, setClear] = createSignal(false);
  const [key, setKey] = createSignal('');
  const [error, setError] = createSignal<null | Problem>(null);

  const origin = () => normalizeOrigin(address().trim());
  const changed = () => server?.hasKey && origin() !== server.origin;
  const title = () => server ? `${t('settings.edit')} · ${server.name}` : t('settings.new');

  async function save() {
    const url = origin();

    if (!url || (url.startsWith('http:') && !consent())) {
      setError('invalid-origin');

      return;
    }

    if (changed() && !key() && !clear()) {
      setError('replace-key');

      return;
    }

    const input = serverInput.safeParse({
      allowHttp: consent(),
      name: name().trim(),
      origin: url,
      ...(server && { target: { id: server.id, revision: server.revision } }),
      ...((clear() || key()) && { apiKey: clear() ? null : key() }),
    });

    if (!input.success) {
      setError('invalid-server');

      return;
    }

    setError(null);

    const issue = await props.submit(input.data);

    if (issue) {
      setError(issue);
    }
  }

  // OpenChamber grants its iframe allow-scripts only. Native form submission is blocked.
  return (
    <div
      aria-label={title()}
      class="card server-form"
      onKeyDown={(event) => {
        if (event.key !== 'Enter' || event.isComposing || props.busy || !(event.target instanceof HTMLInputElement)) {
          return;
        }

        event.preventDefault();
        void save();
      }}
      role="form">
      <strong>{title()}</strong>

      <TextField
        disabled={props.busy}
        label={t('settings.name')}
        maxLength={100}
        onChange={setName}
        required
        value={name()}
      />

      <TextField
        disabled={props.busy}
        inputMode="url"
        label={t('settings.origin')}
        maxLength={2048}
        onChange={(value) => {
          setAddress(value);
          setConsent(false);
        }}
        placeholder="https://omlx.example:8765"
        required
        spellcheck={false}
        value={address()}
      />

      <Show when={origin()?.startsWith('http:')}>
        <label class="server-check">
          <input
            checked={consent()}
            disabled={props.busy}
            onChange={(event) => setConsent(event.currentTarget.checked)}
            type="checkbox"
          />

          {t('settings.http')}
        </label>

        <span class="compact muted">{t('settings.warning')}</span>
      </Show>

      <TextField
        autocomplete="new-password"
        disabled={props.busy || clear()}
        label={t('settings.key')}
        maxLength={4096}
        onChange={setKey}
        password
        value={key()}
      />

      <Show when={!clear()}>
        <span class="compact muted">
          {changed() ? t('error.replace-key') : (server?.hasKey ? t('settings.keep') : t('settings.optional'))}
        </span>
      </Show>

      <Show when={server?.hasKey}>
        <label class="server-check">
          <input
            checked={clear()}
            disabled={props.busy}
            onChange={(event) => {
              setKey('');
              setClear(event.currentTarget.checked);
            }}
            type="checkbox"
          />

          {t('settings.clear')}
        </label>
      </Show>

      <Show when={error()}>{(issue) => <span class="error-text compact" role="alert">{t(`error.${issue()}`)}</span>}</Show>

      <div class="row-start">
        <Button disabled={props.busy} label={t('settings.save')} onClick={() => void save()} size="sm" />

        <Show when={props.cancel}>
          {(cancel) => <Button disabled={props.busy} label={t('common.cancel')} onClick={cancel()} size="sm" variant="ghost" />}
        </Show>
      </div>
    </div>
  );
}

/**
 * Manages connections without exposing saved credentials.
 *
 * @param props Reactive control inputs.
 *
 * @returns The connection list or editor.
 */
export function SettingsTab(props: SettingsProps): JSX.Element {
  const { t } = useContext(Locale);

  const [editing, setEditing] = createSignal<Editing>();
  const [removing, setRemoving] = createSignal<ServerInfo>();
  const [error, setError] = createSignal<null | Problem>(null);

  async function remove(server: ServerInfo) {
    const issue = await props.submit({ id: server.id, revision: server.revision });

    setRemoving(undefined);
    setError(issue);
  }

  return (
    <div class="settings-page">
      <Show
        fallback={<Editor busy={props.busy} cancel={undefined} server={null} submit={props.submit} />}
        when={props.servers.length}>
        <Show
          fallback={(
            <>
              <div class="row">
                <strong>{`${t('settings.servers')} · ${props.servers.length}`}</strong>

                <Button
                  disabled={props.busy}
                  label={t('settings.new')}
                  onClick={() => {
                    setRemoving(undefined);
                    setEditing({ server: null });
                  }}
                  size="sm"
                />
              </div>

              <Show when={error()}>{(issue) => <span class="error-text" role="alert">{t(`error.${issue()}`)}</span>}</Show>

              <span class="compact muted">{t('settings.selection')}</span>

              <div aria-label={t('settings.active')} class="server-cards" role="radiogroup">
                <For each={props.servers}>
                  {(server) => (
                    <div class="card server-card" data-active={String(server.id === props.active)}>
                      <div class="server-card-body">
                        <label class="server-choice">
                          <input
                            aria-label={`${server.name} · ${server.origin}`}
                            checked={server.id === props.active}
                            disabled={props.busy}
                            name="active-server"
                            onChange={() => {
                              setRemoving(undefined);
                              setError(null);
                              props.select(server);
                            }}
                            type="radio"
                          />

                          <span class="server-description">
                            <span class="row-start">
                              <strong>{server.name}</strong>

                              <Show when={server.id === props.active}><Badge label={t('settings.selected')} /></Show>
                            </span>

                            <span class="mono muted">{server.origin}</span>

                            <span class="muted compact">{server.hasKey ? t('settings.saved') : t('settings.public')}</span>
                          </span>
                        </label>

                        <div class="server-actions">
                          <IconButton
                            disabled={props.busy}
                            label={`${t('settings.edit')} ${server.name}`}
                            onClick={() => {
                              setRemoving(undefined);
                              setEditing({ server });
                            }}>
                            <svg aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" viewBox="0 0 24 24">
                              <path d="m14 5 5 5M4 20l5-1L21 7l-4-4L5 15z" />
                            </svg>
                          </IconButton>

                          <IconButton
                            disabled={props.busy}
                            label={`${t('settings.remove')} ${server.name}`}
                            onClick={() => {
                              setError(null);
                              setRemoving(server);
                            }}>
                            <svg aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" viewBox="0 0 24 24">
                              <path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7" />
                            </svg>
                          </IconButton>
                        </div>
                      </div>

                      <Show when={removing() === server}>
                        <ConfirmRow
                          busy={props.busy}
                          confirmLabel={t('settings.remove')}
                          message={t('settings.confirm', { name: server.name, origin: server.origin })}
                          onCancel={() => setRemoving(undefined)}
                          onConfirm={() => void remove(server)}
                        />
                      </Show>
                    </div>
                  )}
                </For>
              </div>
            </>
          )}
          keyed
          when={editing()}>
          {(edit) => (
            <Editor busy={props.busy} cancel={() => setEditing(undefined)} server={edit.server} submit={props.submit} />
          )}
        </Show>
      </Show>
    </div>
  );
}

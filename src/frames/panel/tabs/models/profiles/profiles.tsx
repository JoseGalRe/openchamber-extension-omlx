import { createMemo, createSignal, For, Show, useContext } from 'solid-js';

import { Button } from 'frames/components/button/button.tsx';
import { ConfirmRow } from 'frames/components/confirm-row/confirm-row.tsx';
import { TextField } from 'frames/components/text-field/text-field.tsx';
import { Locale } from 'frames/locale/locale.ts';
import { FIELDS } from 'omlx/generation/generation.ts';
import { canEdit, PARAMETERS, profileEdit, protectedCopy } from 'omlx/profiles/profiles.ts';

import type { ProfilesProps, Selection } from './profiles.types.ts';
import type { Preset, ProfileEdit, Sampling, Scope } from 'omlx/profiles/profiles.types.ts';
import type { JSX } from '@solidjs/web';

const scopes = ['profile', 'template'] as const;

/**
 * Manage generation profiles and shared templates without changing local defaults.
 *
 * @param props Verified snapshot and guarded submission handler.
 *
 * @returns Collection, editor or single-operation confirmation.
 */
export function Profiles(props: ProfilesProps): JSX.Element {
  const { t } = useContext(Locale);

  const [editing, setEditing] = createSignal<Selection>();
  const [name, setName] = createSignal('');
  const [label, setLabel] = createSignal('');
  const [settings, setSettings] = createSignal<Sampling>({});
  const [review, setReview] = createSignal<ProfileEdit>();

  const value = (number: number | undefined) => number === undefined ? t('chat.inherit') : String(number);
  const disabled = () => props.busy || !props.canApply;

  const draft = createMemo(() => {
    const selection = editing();

    if (!selection) {
      return undefined;
    }

    const edit = profileEdit.safeParse({
      action: selection.item ? 'update' : 'create',
      label: label().trim(),
      name: name(),
      revision: props.data.revision,
      scope: selection.scope,
      settings: settings(),
    }).data;

    return edit && canEdit(props.data, edit) ? edit : undefined;
  });

  const invalid = () => name() && label() && !draft();

  function start(scope: Scope, item?: Preset, duplicate = false) {
    setReview(undefined);
    setEditing(item && !duplicate ? { item, scope } : { scope });
    setName(item && !duplicate ? item.name : '');
    setLabel(item?.label ?? '');
    setSettings(item?.settings ?? props.data.sampling);
  }

  function select(scope: Scope, item: Preset, action: 'apply' | 'delete') {
    setReview({ action, name: item.name, revision: props.data.revision, scope });
  }

  function row(scope: Scope, item: Preset) {
    const title = `profiles.${scope}` as const;
    const target = (action: string) => `${action}: ${item.label} (${item.name}) · ${t(title)}`;

    return (
      <div class="profile-row">
        <div class="row">
          <strong>{item.label}</strong>

          <Show when={scope === 'profile' && props.active === item.name}>
            <span class="compact">{t('profiles.current')}</span>
          </Show>
        </div>

        <span class="muted compact mono">{item.name}</span>

        <Show when={item.source}>{(source) => <span class="compact">{t('profiles.link', { name: source() })}</span>}</Show>

        <Show fallback={<span class="muted compact">{t('profiles.advanced')}</span>} when={!item.restricted}>
          <div class="row-start profile-options">
            <Button
              ariaLabel={target(t('profiles.compare'))}
              disabled={props.busy}
              label={t('profiles.compare')}
              onClick={() => select(scope, item, 'apply')}
              size="sm"
              variant="outline"
            />

            <Button
              ariaLabel={target(t('profiles.edit'))}
              disabled={props.busy}
              label={t('profiles.edit')}
              onClick={() => start(scope, item)}
              size="sm"
              variant="ghost"
            />

            <Button
              ariaLabel={target(t('profiles.duplicate'))}
              disabled={props.busy}
              label={t('profiles.duplicate')}
              onClick={() => start(scope, item, true)}
              size="sm"
              variant="ghost"
            />

            <Button
              ariaLabel={target(t('profiles.delete'))}
              disabled={props.busy}
              label={t('profiles.delete')}
              onClick={() => select(scope, item, 'delete')}
              size="sm"
              variant="ghost"
            />
          </div>
        </Show>
      </div>
    );
  }

  function editor(selection: Selection) {
    return (
      <>
        <strong>{t(selection.scope === 'profile' ? 'profiles.profile' : 'profiles.template')}</strong>

        <TextField disabled={Boolean(selection.item)} label={t('profiles.id')} maxLength={32} onChange={setName} value={name()} />

        <span class="compact muted">{t('profiles.help')}</span>

        <TextField label={t('profiles.label')} maxLength={256} onChange={setLabel} value={label()} />

        <For each={PARAMETERS}>
          {(key) => {
            const [min, max, step, title] = FIELDS[key];

            function change(event: InputEvent & { currentTarget: HTMLInputElement }) {
              const field = event.currentTarget;
              const next = { ...settings() };

              if (field.value || field.validity.badInput) {
                next[key] = field.valueAsNumber;
              } else {
                delete next[key];
              }

              setSettings(next);
            }

            return (
              <label class="row profile-number">
                {t(`chat.${title}`)}

                <input
                  aria-label={t(`chat.${title}`)}
                  max={max}
                  min={min}
                  onInput={change}
                  placeholder={t('chat.inherit')}
                  step={step}
                  type="number"
                  value={settings()[key]}
                />
              </label>
            );
          }}
        </For>

        <Show when={invalid()}><p role="alert">{t('profiles.invalid')}</p></Show>

        <div class="row-start policy-actions">
          <Button label={t('common.cancel')} onClick={() => setEditing(undefined)} size="sm" variant="ghost" />

          <Button disabled={!draft()} label={t('policy.review')} onClick={() => setReview(draft())} size="sm" />
        </div>
      </>
    );
  }

  function confirmation(edit: ProfileEdit) {
    const item = props.data[edit.scope].find((entry) => entry.name === edit.name);
    const from = edit.action === 'apply' ? props.data.sampling : item?.settings;
    const to = 'settings' in edit ? edit.settings : item?.settings;
    const backup = edit.action === 'apply' && edit.scope === 'template' && item && protectedCopy(props.data.profile, item);
    const keys = PARAMETERS.filter((key) => from?.[key] !== to?.[key]);
    const title = `profiles.${edit.scope}` as const;

    return (
      <>
        <strong>{`${t(title)} · ${edit.name}`}</strong>

        <Show when={edit.action !== 'delete'}>
          <For each={keys} fallback={<span class="compact muted">{t('profiles.same')}</span>}>
            {(key) => (
              <div class="policy-change">
                <span class="compact muted">{t(`chat.${FIELDS[key][3]}`)}</span>

                <span>{`${value(from?.[key])} → ${value(to?.[key])}`}</span>
              </div>
            )}
          </For>
        </Show>

        <Show when={edit.action === 'apply'}>
          <p>{t('profiles.restore')}</p>

          <Show when={edit.scope === 'template'}><p>{t('profiles.copy')}</p></Show>

          <Show when={props.data.restricted}><p role="alert">{t('profiles.advanced')}</p></Show>
        </Show>

        <Show when={edit.action === 'delete'}><p>{t(`profiles.delete-${edit.scope}`)}</p></Show>

        <Show when={'label' in edit}>
          <p>{t('profiles.save-help', { name: label().trim() })}</p>
        </Show>

        <Show when={backup}>
          {(copy) => (
            <>
              <p role="alert">{t('profiles.protected', { name: copy().name })}</p>

              <Show when={!copy().restricted}>
                <Button label={t('profiles.backup')} onClick={() => start('profile', copy(), true)} size="sm" />
              </Show>
            </>
          )}
        </Show>

        <Show
          fallback={<Button label={t('common.cancel')} onClick={() => setReview(undefined)} size="sm" />}
          when={canEdit(props.data, edit) && props.canApply}>
          <ConfirmRow
            busy={disabled()}
            confirmLabel={t(`profiles.${edit.action}`)}
            confirmVariant={edit.action === 'delete' ? 'destructive' : 'default'}
            message={t('profiles.confirm', { id: props.id, name: edit.name, server: props.server })}
            onCancel={() => setReview(undefined)}
            onConfirm={() => props.submit(edit)}
          />
        </Show>
      </>
    );
  }

  return (
    <>
      <Show when={!props.canApply}><p role="status">{t('policy.idle')}</p></Show>

      <Show when={!review() && !editing()}>
        <Button disabled={props.busy} label={t('profiles.back')} onClick={props.back} size="sm" variant="ghost" />

        <For each={scopes}>
          {(scope) => (
            <section class="profile-list">
              <strong>{t(`profiles.${scope}-list`, { id: props.id, server: props.server })}</strong>

              <For each={props.data[scope]} fallback={<span class="compact muted">{t('profiles.empty')}</span>}>
                {(item) => row(scope, item)}
              </For>

              <Button
                disabled={props.busy}
                label={t(`profiles.new-${scope}`)}
                onClick={() => start(scope)}
                size="sm"
                variant="outline"
              />
            </section>
          )}
        </For>
      </Show>

      <Show keyed when={!review() && editing()}>{editor}</Show>

      <Show keyed when={review()}>{(edit) => confirmation(edit)}</Show>
    </>
  );
}

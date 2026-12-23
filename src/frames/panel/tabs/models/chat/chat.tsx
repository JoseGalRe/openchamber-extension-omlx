import { createMemo, createSignal, For, onSettled, Show, untrack, useContext } from 'solid-js';

import { Button } from 'frames/components/button/button.tsx';
import { ConfirmRow } from 'frames/components/confirm-row/confirm-row.tsx';
import { IconButton } from 'frames/components/icon-button/icon-button.tsx';
import { NumberField } from 'frames/components/number-field/number-field.tsx';
import { Select } from 'frames/components/select/select.tsx';
import { Tabs } from 'frames/components/tabs/tabs.tsx';
import { Toggle } from 'frames/components/toggle/toggle.tsx';
import { Locale } from 'frames/locale/locale.ts';
import { chatVariants } from 'omlx/chat/chat.ts';
import { chatEdit, contextLimit, defaultOutput, FIELDS, isCompatible } from 'omlx/generation/generation.ts';

import { PolicyEditor } from '../policy/policy.tsx';

import type { ChatProps, EditorProps, FieldsProps } from './chat.types.ts';
import type { ChatEdit, Parameters } from 'omlx/generation/generation.types.ts';
import type { Model, Problem } from 'omlx/models/models.types.ts';
import type { JSX } from '@solidjs/web';

function Fields(props: FieldsProps) {
  const { t } = useContext(Locale);

  return (
    <For each={props.keys}>
      {(key) => {
        const [min, upper, step, label] = FIELDS[key];

        const max = () => {
          if (key === 'context') {
            return contextLimit(props.model);
          }

          return ['max_tokens', 'repetition_context_size', 'thinking_budget'].includes(key)
            ? contextLimit(props.model, props.draft.parameters.context)
            : upper;
        };
        const inherited = () => {
          if (key === 'context') {
            return max();
          }

          return key === 'max_tokens' ? defaultOutput(max()) : undefined;
        };

        function change(next: number | undefined) {
          const parameters = { ...props.draft.parameters, [key]: next };

          if (next === undefined) {
            delete parameters[key];
          }

          props.update({ ...props.draft, parameters });
        }

        return (
          <NumberField
            disabled={props.busy}
            id={`chat-${key}`}
            inherited={inherited()}
            label={t(`chat.${label}`)}
            max={max()}
            min={min}
            onChange={change}
            slider={upper <= 100 || key === 'max_tokens' || key === 'context'}
            step={step}
            value={props.draft.parameters[key]}
          />
        );
      }}
    </For>
  );
}

function Generation(props: EditorProps) {
  const { t } = useContext(Locale);

  const variants = createMemo(() => chatVariants(props.model.reasoningLevels));

  function change(choice: Partial<Pick<Parameters, 'reasoning_effort' | 'stop'>>) {
    props.update({ ...props.draft, parameters: { ...props.draft.parameters, ...choice } });
  }

  return (
    <fieldset class="chat-fields" disabled={props.busy}>
      <div class="row">
        <strong>{t('chat.generation')}</strong>

        <Button
          disabled={props.busy}
          label={t('chat.reset-all')}
          onClick={() => props.update({ ...props.draft, parameters: {} })}
          size="sm"
          variant="ghost"
        />
      </div>

      <span class="muted compact">{t('chat.defaults')}</span>

      <Fields {...props} keys={['temperature', 'top_p', 'top_k', 'min_p', 'context', 'max_tokens']} />

      <details>
        <summary>{t('chat.penalties')}</summary>

        <Fields {...props} keys={['repetition_penalty', 'presence_penalty', 'frequency_penalty', 'repetition_context_size']} />
      </details>

      <Show when={variants().length > 0}>
        <details>
          <summary>{t('chat.reasoning')}</summary>

          <Select
            disabled={props.busy}
            label={t('chat.effort')}
            onChange={(id) => change({ reasoning_effort: id || undefined })}
            options={[{ id: '', label: t('chat.inherit') }, ...variants().map(({ id }) => ({ id, label: id }))]}
            value={props.draft.parameters.reasoning_effort ?? ''}
          />

          <Fields {...props} keys={['thinking_budget']} />

          <span class="muted compact">{t('chat.priority')}</span>
        </details>
      </Show>

      <details>
        <summary>{t('chat.advanced')}</summary>

        <Fields {...props} keys={['seed', 'xtc_probability', 'xtc_threshold', 'no_repeat_ngram_size', 'ngram_window']} />
      </details>

      <details>
        <summary>{t('chat.stop')}</summary>

        <label for="chat-stop">{t('chat.sequences')}</label>

        <textarea
          aria-label={t('chat.sequences')}
          id="chat-stop"
          onInput={(event) => {
            const text = event.currentTarget.value;

            change({ stop: text ? text.split('\n') : undefined });
          }}
          placeholder={t('chat.inherit')}
          rows={3}
          spellcheck="false"
          value={props.draft.parameters.stop?.join('\n')}
        />
      </details>
    </fieldset>
  );
}

function saved(model: Model): ChatEdit {
  return {
    id: model.id,
    parameters: model.settings?.parameters ?? {},
    revision: model.settings?.revision ?? 0,
    visible: model.settings?.visible ?? true,
  };
}

/**
 * Edit one automatic OpenCode model while keeping the inventory and its drafts mounted.
 *
 * @param props Current catalog and authenticated operations.
 *
 * @returns Local generation defaults and explicit tool verification for the selected model.
 */
export function ChatDialog(props: ChatProps): JSX.Element {
  const locale = useContext(Locale);

  const { t } = locale;

  const [confirm, setConfirm] = createSignal(false);
  const [error, setError] = createSignal<null | Problem>(null);
  const [notice, setNotice] = createSignal<'probe' | 'saved' | 'testing' | null>(null);
  const isRecovery = untrack(() => Boolean(props.model.hidden));
  const [scope, setScope] = createSignal(isRecovery ? 'remote' : 'local');
  const [visited, setVisited] = createSignal(isRecovery);

  const base = createMemo(() => saved(props.model));
  const draft = createMemo(() => props.draft ?? base());

  const hasChanges = () => props.draft !== undefined;
  const isStale = () => draft().revision !== base().revision;
  const isInvalid = () => !chatEdit.safeParse(draft()).success || !isCompatible(props.model, draft().parameters);
  const tokens = (size: number) => size.toLocaleString(locale.language);

  let isWriting = false;
  let dialog: HTMLDialogElement;

  onSettled(() => dialog.showModal());

  function cancel(event: Event) {
    if (isWriting || props.busy) {
      event.preventDefault();
    }
  }

  function switchScope(id: string) {
    if (props.busy) {
      return;
    }

    setConfirm(false);
    setScope(id);
    setVisited(true);
  }

  function clear() {
    setNotice(null);
    setError(null);
    setConfirm(false);
  }

  function update(next: ChatEdit) {
    clear();
    props.update(JSON.stringify(next) === JSON.stringify(base()) ? undefined : next);
  }

  function discard() {
    clear();
    props.update(undefined);
  }

  async function submit(edit: ChatEdit, action: 'chat' | 'probe') {
    if (isWriting || props.busy) {
      return;
    }

    isWriting = true;
    clear();

    if (action === 'probe') {
      setNotice('testing');
    }

    const issue = await props.configure(edit, action);

    isWriting = false;

    if (issue) {
      setNotice(null);
      setError(issue);

      return;
    }

    discard();
    setNotice(action === 'probe' ? 'probe' : 'saved');
  }

  return (
    <dialog
      aria-labelledby="chat-title"
      class="chat-page"
      onCancel={cancel}
      onClose={() => props.close()}
      ref={(element) => {
        dialog = element;
      }}>
      <header class="row">
        <div>
          <strong class="mono" id="chat-title">{props.model.id}</strong>

          <div class="row-start compact muted">
            <span>{props.server.name}</span>

            <span>{t(props.loaded ? 'models.resident' : 'models.disk')}</span>
          </div>
        </div>

        <IconButton disabled={props.busy} label={t(visited() ? 'policy.close' : 'chat.close')} onClick={() => dialog.close()}>
          <svg aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24">
            <path d="M6 6l12 12M18 6 6 18" stroke-linecap="round" />
          </svg>
        </IconButton>
      </header>

      <div class="model-scope">
        <Tabs
          activeId={scope()}
          items={[{ id: 'local', label: 'OpenCode' }, { id: 'remote', label: t('policy.title') }]}
          onChange={switchScope}
        />
      </div>

      <Show when={visited()}>
        <PolicyEditor
          active={scope() === 'remote'}
          busy={props.busy}
          canApply={props.canApply}
          id={props.model.id}
          policy={props.policy}
          server={props.server}
        />
      </Show>

      <Show when={scope() === 'local' && props.model.hidden}>
        <p class="chat-scroll" role="status">{t('policy.local-hidden')}</p>
      </Show>

      <div class="chat-scroll" hidden={scope() !== 'local' || Boolean(props.model.hidden)}>
        <div class="row chat-visibility">
          <Toggle
            checked={draft().visible}
            disabled={props.busy}
            label={t('chat.visible')}
            onChange={(visible) => update({ ...draft(), visible })}
          />

          <span class="muted compact">{t('chat.local')}</span>
        </div>

        <div class="chat-limits compact muted num">
          <span>
            {t(props.model.context ? 'chat.server-context' : 'chat.fallback', { size: tokens(contextLimit(props.model)) })}
          </span>

          <Show when={props.model.nativeContext}>
            {(size) => <span>{t('chat.native', { size: tokens(size()) })}</span>}
          </Show>

          <Show when={props.model.output}>
            {(size) => <span>{t('chat.server-output', { size: tokens(size()) })}</span>}
          </Show>
        </div>

        <Generation busy={props.busy} draft={draft()} model={props.model} update={update} />

        <details class="chat-probe">
          <summary>{t('chat.diagnostics')}</summary>

          <p>{t(props.model.images ? 'chat.images' : 'chat.text')}</p>

          <p>{t(props.model.settings?.tools ? 'chat.verified' : 'chat.unverified')}</p>

          <Show when={!props.canTest}><p class="muted">{t('chat.idle')}</p></Show>

          <Show
            fallback={(
              <Button
                disabled={props.busy || !props.canTest || hasChanges()}
                label={t('chat.test')}
                onClick={() => setConfirm(true)}
                size="sm"
              />
            )}
            when={confirm() && props.canTest}>
            <ConfirmRow
              busy={props.busy}
              confirmLabel={t('chat.run')}
              confirmVariant="default"
              message={t('chat.confirm', { id: props.model.id, server: props.server.name })}
              onCancel={clear}
              onConfirm={() => void submit(base(), 'probe')}
            />
          </Show>
        </details>

      </div>

      <footer class="chat-actions" hidden={scope() !== 'local' || Boolean(props.model.hidden)}>
        <div class="row">
          <span class="muted compact">{t(hasChanges() ? 'chat.dirty' : 'chat.clean')}</span>

          <div class="row-start">
            <Button
              disabled={!hasChanges() || props.busy}
              label={t('chat.discard')}
              onClick={discard}
              size="sm"
              variant="ghost"
            />

            <Button
              disabled={!hasChanges() || props.busy || isInvalid() || isStale()}
              label={t('settings.save')}
              onClick={() => void submit(draft(), 'chat')}
              size="sm"
            />
          </div>
        </div>

        <Show when={isInvalid()}><p class="error-text" role="alert">{t('chat.invalid')}</p></Show>

        <Show when={isStale() ? 'stale' : error()}>
          {(issue) => <p class="error-text" role="alert">{t(`error.${issue()}`)}</p>}
        </Show>

        <Show when={notice()}>
          {(kind) => {
            const message = () => {
              const code = kind();

              return code === 'probe' ? t(props.model.settings?.tools ? 'chat.verified' : 'chat.failed') : t(`chat.${code}`);
            };

            return <p role="status">{message()}</p>;
          }}
        </Show>
      </footer>
    </dialog>
  );
}

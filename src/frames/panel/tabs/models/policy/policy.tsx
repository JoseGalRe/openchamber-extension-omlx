import { createMemo, createSignal, For, onCleanup, onSettled, Show, untrack, useContext } from 'solid-js';

import { Button } from 'frames/components/button/button.tsx';
import { ConfirmRow } from 'frames/components/confirm-row/confirm-row.tsx';
import { NumberField } from 'frames/components/number-field/number-field.tsx';
import { TextField } from 'frames/components/text-field/text-field.tsx';
import { Toggle } from 'frames/components/toggle/toggle.tsx';
import { Locale } from 'frames/locale/locale.ts';
import { canTune, isSameTuning } from 'omlx/acceleration/acceleration.ts';
import { FIELDS } from 'omlx/generation/generation.ts';
import {
  GENERATION_KEYS,
  isSameGeneration,
  isSamePolicy,
  isValidGeneration,
  LIMITS,
  policyRequest,
  SAMPLING,
} from 'omlx/policy/policy.ts';
import { canEditReasoning, isSameReasoning } from 'omlx/reasoning/reasoning.ts';

import { AccelerationChanges, AccelerationEditor } from '../acceleration/acceleration.tsx';
import { Profiles } from '../profiles/profiles.tsx';
import { reasoningChanges, ReasoningEditor } from '../reasoning/reasoning.tsx';

import type { PolicyProps } from './policy.types.ts';
import type { Tuning } from 'omlx/acceleration/acceleration.types.ts';
import type { Problem } from 'omlx/models/models.types.ts';
import type { Policy, PolicyRequest, Source } from 'omlx/policy/policy.types.ts';
import type { Generation } from 'omlx/profiles/profiles.types.ts';
import type { JSX } from '@solidjs/web';

const aliasLabel = (value: Policy) => value.alias === null ? value.id : `“${value.alias}”`;

/**
 * Review the effect of an administrative change separately from local chat preferences.
 *
 * @param props Selected model, server and guarded operation.
 *
 * @returns The server form and its independent confirmation footer.
 */
export function PolicyEditor(props: PolicyProps): JSX.Element {
  const { t } = useContext(Locale);

  const [base, setBase] = createSignal<Policy>();
  const [alias, setAlias] = createSignal('');
  const [seconds, setSeconds] = createSignal('');
  const [pinned, setPinned] = createSignal(false);
  const [preferred, setPreferred] = createSignal(false);
  const [generation, setGeneration] = createSignal<Policy['generation']>();
  const [reasoning, setReasoning] = createSignal<Policy['reasoning']>();
  const [tuning, setTuning] = createSignal<Tuning>();
  const [previous, setPrevious] = createSignal<Policy>();
  const [review, setReview] = createSignal<Policy>();
  const [recipe, setRecipe] = createSignal<string>();
  const [source, setSource] = createSignal<Source>();
  const [previewError, setPreviewError] = createSignal<Problem>();
  const [analyzing, setAnalyzing] = createSignal(false);
  const [pending, setPending] = createSignal(false);
  const [saved, setSaved] = createSignal(false);
  const [error, setError] = createSignal<null | Problem>(null);

  let isDisposed = false;
  let isRunning = false;
  let settings: HTMLDivElement;

  const draft = createMemo(() => {
    const before = base();

    if (!before) {
      return undefined;
    }

    const otherDefault = before.defaultModel === before.id ? null : before.defaultModel;
    const ttl = seconds() === '' ? null : Number(seconds());

    return {
      ...before,
      alias: alias().trim() || null,
      defaultModel: preferred() ? before.id : otherDefault,
      generation: generation(),
      pinned: pinned(),
      reasoning: reasoning(),
      ttl: pinned() ? before.ttl : ttl,
    };
  });

  const general = () => {
    const before = base();
    const after = draft();

    return before && after && !isSamePolicy(before, after);
  };

  const changed = createMemo(() => {
    const current = base()?.acceleration;
    const next = tuning();

    return current && next && !isSameTuning(current.tuning, next) ? next : undefined;
  });

  const isDirty = () => Boolean(general() || changed());

  const missingDraft = () => {
    const next = changed();

    return next && !canTune(base()?.acceleration, next);
  };

  const invalid = () => {
    return general() && ((!pinned() && !/^\d*$/.test(seconds()))
      || !policyRequest.safeParse({ after: draft(), before: base() }).success);
  };

  const disabled = () => props.busy || pending() || analyzing();
  const locked = () => disabled() || Boolean(changed());
  const isGenerationChanged = () => !isSameGeneration(base()?.generation, generation());
  const isReasoningChanged = () => !isSameReasoning(base()?.reasoning, reasoning());
  const isReset = () => source() === 'reset';
  const recipeText = () => recipe()?.trim() ?? '';
  const hasInvalidGeneration = () => isGenerationChanged() && !isValidGeneration(generation(), base()?.nativeContext);
  const fieldName = (key: keyof Generation) => key === 'context' ? t('policy.context') : t(`chat.${FIELDS[key][3]}`);

  function validationMessage(before: Policy) {
    if (!canEditReasoning(before, reasoning())) {
      return t('reasoning.invalid');
    }

    return t(hasInvalidGeneration() ? 'policy.invalid-generation' : 'policy.invalid');
  }

  function field(key: keyof Generation) {
    const [min, upper, step] = FIELDS[key];

    const max = () => {
      const native = base()?.nativeContext ?? upper;

      if (key === 'context') {
        return native;
      }

      return key === 'max_tokens' ? generation()?.context ?? native : upper;
    };

    return (
      <NumberField
        disabled={locked()}
        id={`server-${key}`}
        label={fieldName(key)}
        max={max()}
        min={min}
        onChange={(value) => setGeneration({ ...generation(), [key]: value })}
        slider={upper <= 100 || max() < upper}
        step={step}
        value={generation()?.[key]}
      />
    );
  }

  function impact(model: Policy) {
    if (!model.loaded) {
      return t('acceleration.next');
    }

    return t(model.pinned ? 'acceleration.reload' : 'acceleration.unload');
  }

  function restore(value: Policy) {
    setBase(value);
    setAlias(value.alias ?? '');
    setSeconds(String(value.ttl ?? ''));
    setPinned(value.pinned);
    setPreferred(value.defaultModel === value.id);
    setGeneration(value.generation);
    setReasoning(value.reasoning);
    setTuning(undefined);
    setSource(undefined);
    setRecipe(undefined);
    setPreviewError(undefined);
    setError(null);
    setReview(undefined);
  }

  async function analyze(original: Policy, selection: Source) {
    if (isRunning || isDirty()) {
      return;
    }

    isRunning = true;
    setAnalyzing(true);
    setPreviewError(undefined);
    setSaved(false);

    const result = await props.policy({ id: original.id, original, source: selection });

    isRunning = false;

    if (isDisposed) {
      return;
    }

    setAnalyzing(false);

    if (result.error || result.value.id !== original.id) {
      setPreviewError(result.error ?? 'stale');

      return;
    }

    // Reset is the last control, but the review starts at the top of the scroll area.
    settings.scrollTop = 0;
    setSource(selection);
    setReview(result.value);
  }

  function cancelReview() {
    setReview(undefined);
    setSource(undefined);
  }

  function confirm(before: Policy, after: Policy) {
    const next = changed();
    const selection = source();

    if (selection) {
      void request({ after, before, source: selection });

      return;
    }

    void request(next ? { before, tuning: next } : { after, before });
  }

  function confirmLabel(before: Policy, after: Policy) {
    if (source()) {
      return t(isReset() ? 'replacement.restore' : 'replacement.import');
    }

    if (before.hidden !== after.hidden) {
      return t(after.hidden ? 'policy.hide' : 'policy.show');
    }

    return t('policy.apply');
  }

  async function request(input: PolicyRequest) {
    if (isRunning || (('before' in input || 'edit' in input) && !props.canApply)) {
      return;
    }

    isRunning = true;
    setPending(true);
    setError(null);
    setSaved(false);

    if ('before' in input) {
      setPrevious(input.before);
    }

    const result = await props.policy(input);

    isRunning = false;

    if (isDisposed) {
      return;
    }

    setPending(false);
    setReview(undefined);

    if (result.error || result.value.id !== props.id) {
      setError(result.error ?? 'stale');

      // An unverified edit must be reconciled with a new read before another submission.
      setBase(undefined);

      return;
    }

    restore(result.value);
    setSaved('before' in input || 'edit' in input);
  }

  function reload() {
    void request({ id: props.id });
  }

  function differences(before: Policy, after: Policy) {
    if (before.hidden !== after.hidden) {
      const from = t(before.hidden ? 'policy.hidden' : 'policy.visible');
      const to = t(after.hidden ? 'policy.hidden' : 'policy.visible');

      return (
        <>
          <div class="policy-change">
            <span class="compact muted">{t('policy.catalog')}</span>

            <span>{`${from} → ${to}`}</span>
          </div>

          <p>{t(after.hidden ? 'policy.hide-impact' : 'policy.show-impact')}</p>

          <p class="compact muted">{t('policy.keep-local')}</p>
        </>
      );
    }

    const prior = before.acceleration?.tuning;
    const current = after.acceleration?.tuning;

    if (prior && current && !isSameTuning(prior, current)) {
      return <AccelerationChanges after={current} before={prior} />;
    }

    const duration = (value: null | number) => value === null ? t('policy.inherit') : t('policy.duration', { count: value });
    const pin = (value: boolean) => t(value ? 'policy.on' : 'policy.off');
    const number = (value: number | undefined) => String(value ?? t('chat.inherit'));

    const changes = [
      [t('profiles.active'), before.active ?? t('policy.none'), after.active ?? t('policy.none')],
      [t('policy.alias'), aliasLabel(before), aliasLabel(after)],
      [t('policy.pin'), pin(before.pinned), pin(after.pinned)],
      [t('policy.default'), before.defaultModel ?? t('policy.none'), after.defaultModel ?? t('policy.none')],
      [t('policy.ttl'), duration(before.ttl), duration(after.ttl)],
      ...GENERATION_KEYS.map((key) => [fieldName(key), number(before.generation?.[key]), number(after.generation?.[key])]),
      ...reasoningChanges(t, before.reasoning, after.reasoning),
    ].filter(([, from, to]) => from !== to);

    return (
      <>
        <For each={changes}>
          {([name, from, to]) => (
            <div class="policy-change">
              <span class="compact muted">{name}</span>

              <span>{`${from} → ${to}`}</span>
            </div>
          )}
        </For>

        <p class="compact muted">
          {t(before.defaultModel && before.defaultModel !== after.defaultModel ? 'policy.recovery' : 'policy.reenter')}
        </p>
      </>
    );
  }

  onSettled(reload);

  onCleanup(() => {
    isDisposed = true;
  });

  return (
    <Show when={props.active}>
      <div
        aria-label={t('policy.title')}
        class="chat-scroll policy"
        ref={(element) => {
          settings = element;
        }}
        role="region">
        <p class="compact muted">{t('policy.scope', { server: props.server.name })}</p>

        <Show keyed when={base()?.library}>
          {(data) => (
            <Profiles
              active={base()?.active}
              back={reload}
              busy={disabled()}
              canApply={props.canApply}
              data={data}
              id={props.id}
              server={props.server.name}
              submit={(edit) => void request({ edit, id: props.id })}
            />
          )}
        </Show>

        <Show when={!base()?.library && base()}>
          {(before) => (
            <Show
              fallback={(
                <>
                  <Toggle
                    checked={!before().hidden}
                    disabled={disabled() || isDirty() || (!before().hidden && before().id === before().defaultModel)}
                    label={t('policy.visibility')}
                    onChange={(visible) => setReview({ ...before(), hidden: visible ? undefined : true })}
                  />

                  <Show when={!before().hidden && before().id === before().defaultModel}>
                    <span class="compact muted">{t('policy.protected')}</span>
                  </Show>

                  <Show when={before().hidden}>
                    <p class="compact muted">{t('policy.local-hidden')}</p>
                  </Show>

                  <Show when={!before().hidden}>
                    <div class="row profile-summary">
                      <div>
                        <span class="compact muted">{t('profiles.active')}</span>

                        <strong>{before().active ?? t('policy.none')}</strong>
                      </div>

                      <Button
                        disabled={disabled() || isDirty()}
                        label={t('profiles.manage')}
                        onClick={() => void request({ id: props.id, profiles: true })}
                        size="sm"
                        variant="outline"
                      />
                    </div>

                    <details open={untrack(() => Boolean(recipe()))}>
                      <summary>{t('replacement.recipes')}</summary>

                      <div class="replacement">
                        <label for="model-recipe">{t('replacement.label')}</label>

                        <textarea
                          aria-label={t('replacement.label')}
                          autocomplete="off"
                          disabled={disabled() || isDirty()}
                          id="model-recipe"
                          maxlength={9000}
                          onInput={(event) => {
                            setRecipe(event.currentTarget.value);
                            setPreviewError(undefined);
                          }}
                          placeholder="omlx-recipe:1:…"
                          rows={3}
                          spellcheck="false"
                          value={recipe()}
                        />

                        <p class="compact muted">{t('replacement.recipe-help')}</p>

                        <Button
                          disabled={disabled() || isDirty() || !recipeText() || !props.canApply}
                          label={t('replacement.analyze')}
                          onClick={() => void analyze(before(), { recipe: recipeText() })}
                          size="sm"
                          variant="outline"
                        />
                      </div>
                    </details>

                    <Show fallback={<p class="compact muted">{t('policy.unsupported')}</p>} when={before().generation !== null}>
                      <details>
                        <summary>{t('policy.limits')}</summary>

                        <Show when={before().nativeContext}>
                          {(size) => <p class="compact muted">{t('chat.native', { size: size() })}</p>}
                        </Show>

                        <For each={LIMITS}>{field}</For>
                      </details>

                      <details>
                        <summary>{t('chat.generation')}</summary>

                        <For each={SAMPLING}>{field}</For>

                        <Button
                          disabled={locked() || isSameGeneration(generation(), undefined)}
                          label={t('policy.reset-generation')}
                          onClick={() => setGeneration(undefined)}
                          size="sm"
                          variant="outline"
                        />
                      </details>
                    </Show>

                    <Show
                      fallback={<p class="compact muted">{t('reasoning.unsupported')}</p>}
                      when={before().reasoning !== null}>
                      <ReasoningEditor
                        current={before()}
                        disabled={locked()}
                        draft={reasoning() ?? {}}
                        update={(changes) => setReasoning((current) => ({ ...current, ...changes }))}
                      />
                    </Show>

                    <Show keyed when={before().acceleration}>
                      {(current) => (
                        <AccelerationEditor
                          current={current}
                          disabled={disabled()}
                          draft={tuning() ?? current.tuning}
                          locked={Boolean(general())}
                          update={setTuning}
                        />
                      )}
                    </Show>

                    <Show when={changed()}><p class="compact">{impact(before())}</p></Show>

                    <TextField
                      disabled={locked()}
                      label={t('policy.alias')}
                      maxLength={512}
                      onChange={setAlias}
                      spellcheck={false}
                      value={alias()}
                    />

                    <span class="compact muted">{t('policy.alias-help', { id: props.id })}</span>

                    <Toggle checked={pinned()} disabled={locked()} label={t('policy.pin')} onChange={setPinned} />

                    <Toggle checked={preferred()} disabled={locked()} label={t('policy.default')} onChange={setPreferred} />

                    <TextField
                      disabled={locked() || pinned()}
                      inputMode="numeric"
                      label={t('policy.ttl')}
                      onChange={setSeconds}
                      value={seconds()}
                    />

                    <span class="compact muted">{t(pinned() ? 'policy.fixed' : 'policy.ttl-help')}</span>

                    <details>
                      <summary>{t('replacement.restore')}</summary>

                      <div class="replacement">
                        <p class="compact muted">{t('replacement.reset-help')}</p>

                        <Button
                          disabled={disabled() || isDirty() || !props.canApply}
                          label={t('replacement.preview')}
                          onClick={() => void analyze(before(), 'reset')}
                          size="sm"
                          variant="outline"
                        />
                      </div>
                    </details>
                  </Show>

                  <Show when={previous()}>
                    {(prior) => (
                      <details>
                        <summary>{t('policy.previous')}</summary>

                        {differences(prior(), before())}
                      </details>
                    )}
                  </Show>
                </>
              )}
              when={review()}>
              {(after) => (
                <>
                  <strong>{t('policy.review')}</strong>

                  <Show when={source()}>
                    <p>{t(isReset() ? 'replacement.reset-impact' : 'replacement.recipe-impact')}</p>

                    <Show when={before().alias !== after().alias}><p>{t('replacement.alias')}</p></Show>
                  </Show>

                  <Show
                    fallback={(
                      <>
                        {differences(before(), after())}

                        <Show when={!source() && isGenerationChanged()}>
                          <p>{t('policy.generation-impact')}</p>
                        </Show>

                        <Show when={!source() && isReasoningChanged()}>
                          <p>{t('reasoning.impact')}</p>
                        </Show>

                        <Show
                          when={before().active && !isReset() && (source() || isGenerationChanged() || isReasoningChanged())}>
                          <p>{t('acceleration.profile')}</p>
                        </Show>

                        <Show when={before().pinned !== after().pinned || before().ttl !== after().ttl}>
                          <p>{t('policy.impact')}</p>
                        </Show>
                      </>
                    )}
                    when={changed()}>
                    {(next) => (
                      <>
                        <Show when={before().acceleration}>
                          {(current) => <AccelerationChanges after={next()} before={current().tuning} />}
                        </Show>

                        <p>{impact(before())}</p>

                        <Show when={before().active}><p>{t('acceleration.profile')}</p></Show>
                      </>
                    )}
                  </Show>
                </>
              )}
            </Show>
          )}
        </Show>
      </div>

      <footer class="chat-actions">
        <Show when={analyzing()}><p role="status">{t('replacement.analyzing')}</p></Show>

        <Show when={previewError()}>
          {(issue) => (
            <>
              <p class="error-text" role="alert">{t(`error.${issue()}`)}</p>

              <Show when={issue() === 'stale'}>
                <Button label={t('common.refresh')} onClick={reload} size="sm" />
              </Show>
            </>
          )}
        </Show>

        <Show when={pending()}><p role="status">{t(base() ? 'policy.saving' : 'common.reading')}</p></Show>

        <Show when={error()}>
          {(issue) => (
            <>
              <p class="error-text" role="alert">{t(`error.${issue()}`)}</p>

              <Button label={t('common.refresh')} onClick={reload} size="sm" />
            </>
          )}
        </Show>

        <Show when={base()?.library && saved()}><p role="status">{t('profiles.saved')}</p></Show>

        <Show when={!base()?.library && base()}>
          {(before) => (
            <>
              <Show when={!props.canApply && !pending()}><p role="status">{t('policy.idle')}</p></Show>

              <Show when={invalid()}>
                <p class="error-text" role="alert">{validationMessage(before())}</p>
              </Show>

              <Show when={missingDraft()}>
                <p class="error-text" role="alert">{t('acceleration.required')}</p>
              </Show>

              <Show when={saved() && !isDirty()}><p role="status">{t('policy.saved')}</p></Show>

              <Show
                fallback={(
                  <div class="row-start policy-actions">
                    <Button
                      disabled={!isDirty() || disabled()}
                      label={t('policy.discard')}
                      onClick={() => restore(before())}
                      size="sm"
                      variant="ghost"
                    />

                    <Button
                      disabled={!isDirty() || disabled() || invalid() || !props.canApply || Boolean(missingDraft())}
                      label={t('policy.review')}
                      onClick={() => setReview(draft())}
                      size="sm"
                    />
                  </div>
                )}
                when={review()}>
                {(after) => (
                  <ConfirmRow
                    busy={disabled() || !props.canApply}
                    confirmLabel={confirmLabel(before(), after())}
                    confirmVariant={isReset() ? 'destructive' : 'default'}
                    message={t('policy.confirm', { id: props.id, server: props.server.name })}
                    onCancel={cancelReview}
                    onConfirm={() => confirm(before(), after())}
                  />
                )}
              </Show>
            </>
          )}
        </Show>
      </footer>
    </Show>
  );
}

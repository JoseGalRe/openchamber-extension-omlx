import { For, Show, useContext } from 'solid-js';

import { Select } from 'frames/components/select/select.tsx';
import { Toggle } from 'frames/components/toggle/toggle.tsx';
import { Locale } from 'frames/locale/locale.ts';
import { isSameTuning } from 'omlx/acceleration/acceleration.ts';

import type { AccelerationProps, ChangesProps } from './acceleration.types.ts';
import type { Tuning } from 'omlx/acceleration/acceleration.types.ts';
import type { Translator } from 'openchamber/i18n/i18n.types.ts';
import type { JSX } from '@solidjs/web';

const fields = ['enabled', 'draft', 'quant', 'verify', 'group', 'block'] as const;

function display(t: Translator, key: keyof Tuning, value: Tuning[keyof Tuning]) {
  if (key === 'enabled') {
    return t(value ? 'policy.on' : 'policy.off');
  }

  if (key === 'quant') {
    return value ? `${value} bits` : t('acceleration.original');
  }

  if (key === 'verify') {
    if (value === 'off' || value === 'dflash') {
      return t('acceleration.fixed');
    }

    return t(value ? 'acceleration.adaptive' : 'acceleration.default');
  }

  return value === null ? t(key === 'draft' ? 'policy.none' : 'acceleration.auto') : String(value);
}

/**
 * Review effective settings using the same labels as the controls.
 *
 * @param props Original and proposed settings.
 *
 * @returns Changed values and recovery guidance.
 */
export function AccelerationChanges(props: ChangesProps): JSX.Element {
  const { t } = useContext(Locale);

  return (
    <>
      <For each={fields.filter((key) => props.before[key] !== props.after[key])}>
        {(key) => (
          <div class="policy-change">
            <span class="compact muted">{t(`acceleration.${key}`)}</span>

            <span>{`${display(t, key, props.before[key])} → ${display(t, key, props.after[key])}`}</span>
          </div>
        )}
      </For>

      <p class="compact muted">{t('acceleration.recovery')}</p>
    </>
  );
}

/**
 * Configure a compatible target with a hidden draft checkpoint.
 *
 * @param props Current server settings and draft owner.
 *
 * @returns Collapsible DFlash settings.
 */
export function AccelerationEditor(props: AccelerationProps): JSX.Element {
  const { t } = useContext(Locale);

  const hasChanges = () => !isSameTuning(props.current.tuning, props.draft);

  function select<K extends Exclude<keyof Tuning, 'enabled'>>(key: K, values: Tuning[K][]) {
    function change(id: string) {
      for (const value of values) {
        if (String(value ?? '') === id) {
          props.update({ ...props.draft, [key]: value });

          return;
        }
      }
    }

    return (
      <Select
        disabled={props.disabled || props.locked || (key === 'group' && !props.draft.quant)}
        label={t(`acceleration.${key}`)}
        onChange={change}
        options={values.map((entry) => ({ id: String(entry ?? ''), label: display(t, key, entry) }))}
        value={String(props.draft[key] ?? '')}
      />
    );
  }

  return (
    <details open={hasChanges()}>
      <summary>{t('acceleration.title', { state: t(props.draft.enabled ? 'policy.on' : 'policy.off') })}</summary>

      <div class="acceleration">
        <Show when={props.current.failed}><p role="alert">{t('acceleration.failed')}</p></Show>

        <Show when={props.current.issue}>{(issue) => <p>{t(`acceleration.${issue()}`)}</p>}</Show>

        <Show when={!props.current.issue}>
          <Show when={props.locked}><p class="compact muted">{t('acceleration.separate')}</p></Show>

          <Show when={props.current.choices.length === 0}><p>{t('acceleration.empty')}</p></Show>

          <Toggle
            checked={props.draft.enabled}
            disabled={props.disabled || props.locked || (props.current.choices.length === 0 && !props.draft.enabled)}
            label={t('acceleration.enabled')}
            onChange={(enabled) => props.update({ ...props.draft, enabled })}
          />

          <Show when={props.current.choices.length}>
            {select('draft', [null, ...props.current.choices])}

            <span class="compact muted">{t('acceleration.match')}</span>

            {select('quant', [4, 8, 2, 0])}

            {select('verify', [null, 'adaptive', props.current.tuning.verify === 'off' ? 'off' : 'dflash'])}

            <details>
              <summary>{t('acceleration.advanced')}</summary>

              <div class="acceleration">
                {select('group', [32, 64, 128])}

                {select('block', [null, 4, 8])}
              </div>
            </details>
          </Show>
        </Show>
      </div>
    </details>
  );
}

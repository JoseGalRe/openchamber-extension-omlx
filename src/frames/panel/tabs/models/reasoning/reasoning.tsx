import { Show, useContext } from 'solid-js';

import { NumberField } from 'frames/components/number-field/number-field.tsx';
import { Select } from 'frames/components/select/select.tsx';
import { Toggle } from 'frames/components/toggle/toggle.tsx';
import { Locale } from 'frames/locale/locale.ts';
import { FIELDS } from 'omlx/generation/generation.ts';
import { REASONING_KEYS } from 'omlx/reasoning/reasoning.ts';

import type { ReasoningProps } from './reasoning.types.ts';
import type { Policy } from 'omlx/policy/policy.types.ts';
import type { Reasoning } from 'omlx/reasoning/reasoning.types.ts';
import type { Translator } from 'openchamber/i18n/i18n.types.ts';
import type { JSX } from '@solidjs/web';

const modes = [undefined, true, false] as const;
const modeId = (value: 'auto' | boolean = 'auto') => String(value);

function display(t: Translator, key: keyof Reasoning, value: Reasoning[keyof Reasoning]) {
  if (key === 'tools' || key === 'budget') {
    return String(value ?? t('chat.inherit'));
  }

  if (key !== 'limited' && value === undefined) {
    return t('reasoning.auto');
  }

  return t(value ? 'policy.on' : 'policy.off');
}

/**
 * Localize the tool and reasoning rows for both review and recovery.
 *
 * @param t Current translator.
 * @param before Verified original overrides.
 * @param after Requested or observed overrides.
 *
 * @returns Label, previous value and next value for each field.
 */
export function reasoningChanges(t: Translator, before: Policy['reasoning'], after: Policy['reasoning']): string[][] {
  return REASONING_KEYS.map((key) => [
    t(`reasoning.${key}`),
    display(t, key, before?.[key]),
    display(t, key, after?.[key]),
  ]);
}

/**
 * Edit tool result limits and template-dependent reasoning defaults.
 *
 * @param props Model capabilities, pending overrides and update handler.
 *
 * @returns Independent tool and reasoning disclosures.
 */
export function ReasoningEditor(props: ReasoningProps): JSX.Element {
  const { t } = useContext(Locale);

  function tokens(key: 'budget' | 'tools') {
    const [min, max, step] = FIELDS.max_tokens;

    return (
      <NumberField
        disabled={props.disabled}
        id={`server-${key}`}
        label={t(`reasoning.${key}`)}
        max={max}
        min={min}
        onChange={(value) => props.update({ [key]: value })}
        slider={false}
        step={step}
        value={props.draft[key]}
      />
    );
  }

  function mode(key: 'cache' | 'enabled' | 'history') {
    function change(id: string) {
      const value = modes.find((entry) => modeId(entry) === id);

      if (key === 'enabled' && value === false && props.draft.limited) {
        props.update({ budget: undefined, enabled: false, limited: undefined });

        return;
      }

      props.update({ [key]: value });
    }

    return (
      <Select
        disabled={props.disabled}
        label={t(`reasoning.${key}`)}
        onChange={change}
        options={modes.map((entry) => ({ id: modeId(entry), label: display(t, key, entry) }))}
        value={modeId(props.draft[key])}
      />
    );
  }

  function limit(checked: boolean) {
    props.update(checked ? { limited: true } : { budget: undefined, limited: undefined });
  }

  return (
    <>
      <details>
        <summary>{t('reasoning.title')}</summary>

        {tokens('tools')}

        <p class="compact muted">{t('reasoning.tools-help')}</p>
      </details>

      <details>
        <summary>{t('chat.reasoning')}</summary>

        <Show
          fallback={<p class="compact muted">{t('reasoning.unavailable')}</p>}
          when={props.current.thinkingDefault !== undefined}>
          <div class="reasoning">
            {mode('enabled')}

            <span class="compact muted">
              {t('reasoning.default', { mode: t(props.current.thinkingDefault ? 'policy.on' : 'policy.off') })}
            </span>

            <Show when={props.draft.enabled !== false || props.draft.limited}>
              <Toggle
                checked={Boolean(props.draft.limited)}
                disabled={props.disabled}
                label={t('reasoning.limited')}
                onChange={limit}
              />

              <Show when={props.draft.limited}>
                {tokens('budget')}

                <span class="compact muted">{t('reasoning.budget-help')}</span>
              </Show>
            </Show>

            <Show when={props.current.canPreserve}>{mode('history')}</Show>

            {mode('cache')}

            <span class="compact muted">{t('reasoning.cache-help')}</span>
          </div>
        </Show>
      </details>
    </>
  );
}

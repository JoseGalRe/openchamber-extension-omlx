import { Show, useContext } from 'solid-js';

import { Locale } from 'frames/locale/locale.ts';

import { Button } from '../button/button.tsx';

import type { NumberFieldProps } from './number-field.types.ts';
import type { JSX } from '@solidjs/web';

/**
 * Edit a numeric override with a shared reset and optional slider.
 *
 * @param props Current draft value, limits and change handler.
 *
 * @returns A labeled input and reset control.
 */
export function NumberField(props: NumberFieldProps): JSX.Element {
  const { t } = useContext(Locale);

  function input(event: InputEvent & { currentTarget: HTMLInputElement }) {
    const field = event.currentTarget;

    props.onChange(field.value || field.validity.badInput ? field.valueAsNumber : undefined);
  }

  return (
    <div class={props.value === undefined ? 'chat-field inherited' : 'chat-field'}>
      <label for={props.id}>{props.label}</label>

      <Show when={props.slider}>
        <input
          aria-label={t('chat.adjust', { name: props.label })}
          disabled={props.disabled}
          max={props.max}
          min={props.min}
          onInput={input}
          step={props.step}
          type="range"
          value={props.value ?? props.inherited}
        />
      </Show>

      <input
        aria-label={props.label}
        disabled={props.disabled}
        id={props.id}
        max={props.max}
        min={props.min}
        onInput={input}
        placeholder={String(props.inherited ?? t('chat.inherit'))}
        step={props.step === 1 ? 1 : 'any'}
        type="number"
        value={props.value}
      />

      <Button
        ariaLabel={t('chat.reset', { name: props.label })}
        disabled={props.value === undefined || props.disabled}
        label="↶"
        onClick={() => props.onChange(undefined)}
        size="sm"
        variant="ghost"
      />
    </div>
  );
}

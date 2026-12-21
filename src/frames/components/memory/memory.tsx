import { useContext } from 'solid-js';

import { Locale } from 'frames/locale/locale.ts';

import { Meter } from '../meter/meter.tsx';

import type { MemoryProps } from './memory.types.ts';
import type { JSX } from '@solidjs/web';

/**
 * Formats a binary memory measurement using the frame locale.
 *
 * @param bytes Memory size in bytes.
 * @param language Current frame locale.
 *
 * @returns A localized GiB value.
 */
export function gib(bytes: number, language: string): string {
  const size = (bytes / 2 ** 30).toLocaleString(language, { maximumFractionDigits: 1, minimumFractionDigits: 1 });

  return `${size} GiB`;
}

/**
 * Shows model pool usage and its capacity.
 *
 * @param props Reactive control inputs.
 *
 * @returns Memory summary and meter.
 */
export function Memory(props: MemoryProps): JSX.Element {
  const locale = useContext(Locale);

  const { t } = locale;

  const percent = () => Math.round((props.view.memory / props.view.limit) * 100);

  return (
    <div class="memory">
      <div class="row compact">
        <strong>{t('models.memory')}</strong>

        <span class="num">
          {props.compact
            ? `${gib(props.view.memory, locale.language)} / ${gib(props.view.limit, locale.language)}`
            : `${percent()} %`}
        </span>
      </div>

      <Meter label={t('models.memory')} tone={percent() >= 90 ? 'error' : (percent() >= 70 ? 'warning' : 'primary')} value={percent()} />
    </div>
  );
}

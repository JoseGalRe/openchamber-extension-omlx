import { untrack } from 'solid-js';

import packageJson from '#root/package.json' with { type: 'json' };

import { createLocale } from '../locale/locale.ts';

import type { StatusProps } from './status.types.ts';
import type { JSX } from '@solidjs/web';

/**
 * Renders the extension version in Work Status.
 *
 * @param props The frame's host bridge.
 *
 * @returns A localized status section.
 */
export function StatusSection(props: StatusProps): JSX.Element {
  const { t } = createLocale(untrack(() => props.host));

  return (
    <div class="status-shell">
      <span class="muted">{t('common.version', { version: packageJson.version })}</span>
    </div>
  );
}

import { untrack } from 'solid-js';

import packageJson from '#root/package.json' with { type: 'json' };

import { Section } from '../components/section/section.tsx';
import { createLocale, Locale } from '../locale/locale.ts';
import { createSectionPreferences, Sections } from '../sections/sections.ts';

import type { PanelProps } from './panel.types.ts';
import type { JSX } from '@solidjs/web';

/**
 * Hosts the shared panel and page controls.
 *
 * @param props Frame bridge and optional device storage.
 *
 * @returns The localized extension panel.
 */
export function Panel(props: PanelProps): JSX.Element {
  const locale = createLocale(untrack(() => props.host));
  const sections = createSectionPreferences(() => props.storage);
  const { t } = locale;

  return (
    <Locale value={locale}>
      <Sections value={sections}>
        <div class="panel-shell">
          <Section id="extension" title="oMLX">
            <span class="muted">{t('common.version', { version: packageJson.version })}</span>
          </Section>
        </div>
      </Sections>
    </Locale>
  );
}

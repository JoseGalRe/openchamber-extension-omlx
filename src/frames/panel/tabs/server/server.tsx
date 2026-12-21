import { Show, useContext } from 'solid-js';

import { Card } from 'frames/components/card/card.tsx';
import { FieldRow } from 'frames/components/field-row/field-row.tsx';
import { gib, Memory } from 'frames/components/memory/memory.tsx';
import { Section } from 'frames/components/section/section.tsx';
import { Locale } from 'frames/locale/locale.ts';

import type { ServerProps } from './server.types.ts';
import type { JSX } from '@solidjs/web';

/**
 * Shows connection details, resources and diagnostics.
 *
 * @param props Reactive control inputs.
 *
 * @returns Connection, resources and diagnostic sections.
 */
export function ServerTab(props: ServerProps): JSX.Element {
  const locale = useContext(Locale);

  const { t } = locale;

  const issue = () => {
    return props.view.inventoryError ?? props.view.statusError ?? props.view.catalogError;
  };

  return (
    <div class="tab-grid">
      <Section id="server.connection" summary={props.view.origin} title={t('server.connection')}>
        <Card>
          <div class="field-list">
            <FieldRow label={t('server.address')} mono value={props.view.origin.replace(/^https?:\/\//, '')} />

            <FieldRow label={t('server.transport')} value={props.view.origin.startsWith('https:') ? 'HTTPS' : t('server.http')} />

            <FieldRow label={t('server.access')} value={issue() ? t('server.limited') : t('server.authorized')} />
          </div>
        </Card>
      </Section>

      <Section id="server.resources" title={t('server.resources')}>
        <Card>
          <Show when={props.view.limit > 0}><Memory view={props.view} /></Show>

          <div class="field-list">
            <FieldRow label={t('models.used')} value={gib(props.view.memory, locale.language)} />

            <Show when={props.view.limit > 0}>
              <FieldRow label={t('models.remaining')} value={gib(Math.max(0, props.view.limit - props.view.memory), locale.language)} />
            </Show>

            <FieldRow label={t('models.resident')} value={t('models.count', { loaded: props.view.loaded, total: props.view.total })} />

            <FieldRow label={t('models.default')} mono value={props.view.defaultModel ?? '—'} />
          </div>
        </Card>
      </Section>

      <Section defaultCollapsed id="server.diagnostics" summary={issue() || props.stale ? t('server.limited') : t('server.ok')} title={t('server.diagnostics')} wide>
        <Card>
          <FieldRow label={t('server.requests')} value={String(props.view.active ?? '—')} />

          <Show when={issue()}>{(error) => <span class="error-text compact">{t(`error.${error()}`)}</span>}</Show>
        </Card>
      </Section>
    </div>
  );
}

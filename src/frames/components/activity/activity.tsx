import { createMemo, Show, useContext } from 'solid-js';

import { Badge } from 'frames/components/badge/badge.tsx';
import { FieldRow } from 'frames/components/field-row/field-row.tsx';
import { gib } from 'frames/components/memory/memory.tsx';
import { Meter } from 'frames/components/meter/meter.tsx';
import { Locale } from 'frames/locale/locale.ts';
import { HISTORY_MS } from 'frames/monitor/monitor.ts';

import type { DetailNoticeProps, PhaseProps, SpeedTraceProps, SummaryProps } from './activity.types.ts';
import type { Sample } from 'frames/monitor/monitor.types.ts';
import type { TranslationKey } from 'openchamber/i18n/i18n.types.ts';
import type { JSX } from '@solidjs/web';

function number(value: null | number, language: string) {
  return value === null ? '—' : value.toLocaleString(language, { maximumFractionDigits: 1 });
}

/**
 * Format a measured token rate without substituting zero for missing data.
 *
 * @param value Tokens per second, when known.
 * @param language Active locale.
 *
 * @returns Localized rate with units or a dash.
 */
export function rate(value: null | number, language: string): string {
  return value === null ? '—' : `${number(value, language)} tok/s`;
}

/**
 * Describe live work even when the key cannot read individual generation speeds.
 *
 * @param sample Most recent activity for this server.
 *
 * @returns Localizable activity label.
 */
export function activityState(sample: Sample): TranslationKey {
  if (sample.active) {
    return sample.models.some((item) => item.generating) ? 'activity.generating' : 'activity.busy';
  }

  if (sample.waiting) {
    return 'activity.queued';
  }

  return sample.loading ? 'models.loading' : 'activity.idle';
}

/**
 * Plot the selected server's last minute without filling gaps with idle readings.
 *
 * @param props Latest server sample.
 *
 * @returns Current output rate and a fixed time axis.
 */
export function SpeedTrace(props: SpeedTraceProps): JSX.Element {
  const locale = useContext(Locale);

  const { t } = locale;

  const latest = () => props.sample?.history.at(-1);

  function state(): string {
    const sample = props.sample;

    return t(sample && latest() ? activityState(sample) : 'activity.no-data');
  }

  const peak = createMemo(() => Math.max(0, ...(props.sample?.history.map((point) => point.speed) ?? [])));

  const scale = createMemo(() => {
    const high = props.compact ? peak() : Math.max(peak(), props.sample?.average ?? 0);

    return high ? Math.ceil(high / 10) * 10 : 60;
  });

  const y = (speed: number) => 44 - 40 * speed / scale();

  const trace = createMemo(() => {
    const points = props.sample?.history ?? [];
    const first = points[0];
    const last = points.at(-1);

    if (!first || !last) {
      return null;
    }

    const x = (at: number) => 300 * (1 - (last.at - at) / HISTORY_MS);
    const line = points.map((point) => `${x(point.at)},${y(point.speed)}`).join(' ');

    return { area: `${x(first.at)},44 ${line} 300,44`, line, y: y(last.speed) };
  });

  return (
    <div aria-label={t('activity.history')} class="generation num" role="group">
      <strong class="trace-rate" title={t('activity.speed')}>{rate(latest()?.speed ?? null, locale.language)}</strong>

      <span class="trace-state compact muted">
        <Show when={props.sample?.models.some((item) => item.generating) && latest()}>
          <span class="dot" data-tone="success" />
        </Show>

        {state()}
      </span>

      <div aria-hidden="true" class="trace-plot">
        <Show when={!props.compact}>
          <div class="trace-scale muted">
            <span>{number(scale(), locale.language)}</span>

            <span>{number(scale() / 2, locale.language)}</span>

            <span>0</span>
          </div>
        </Show>

        <svg aria-hidden="true" class="speed-trace" preserveAspectRatio="none" viewBox="0 0 300 48">
          <path
            d={props.compact ? 'M0 44H300' : 'M0 4H300 M0 24H300 M0 44H300'}
            opacity=".24"
            stroke="currentColor"
            stroke-dasharray="3 4"
            vector-effect="non-scaling-stroke"
          />

          <Show when={trace()}>
            {(plot) => (
              <>
                <Show when={!props.compact}>
                  <defs>
                    <linearGradient id="output-area" x1="0" x2="0" y1="0" y2="1">
                      <stop stop-color="currentColor" stop-opacity=".32" />

                      <stop offset="1" stop-color="currentColor" stop-opacity=".02" />
                    </linearGradient>
                  </defs>

                  <polygon fill="url(#output-area)" points={plot().area} />

                  <Show when={props.sample?.average}>
                    {(average) => (
                      <path
                        d={`M0 ${y(average())}H300`}
                        opacity=".7"
                        stroke="currentColor"
                        stroke-dasharray="5 5"
                        vector-effect="non-scaling-stroke"
                      />
                    )}
                  </Show>
                </Show>

                <polyline
                  fill="none"
                  points={plot().line}
                  stroke="currentColor"
                  stroke-linejoin="round"
                  stroke-width="1.6"
                  vector-effect="non-scaling-stroke"
                />

                <circle cx="299" cy={plot().y} fill="currentColor" r="1.5" />
              </>
            )}
          </Show>
        </svg>
      </div>

      <span class="trace-start muted">−60 s</span>

      <span class="trace-peak muted">
        <span>{t('activity.peak')}</span>

        {` ${rate(latest() ? peak() : null, locale.language)}`}
      </span>

      <span class="trace-end muted">{t('activity.now')}</span>
    </div>
  );
}

function Phase(props: PhaseProps) {
  const { t } = useContext(Locale);

  function label(): string {
    if (props.item.generating) {
      return t('activity.generating');
    }

    if (props.item.prefilling) {
      return t('activity.processing');
    }

    return props.item.active ? t('activity.busy') : t('activity.queued');
  }

  return <Badge label={label()} tone="success" />;
}

/**
 * Shows live counters for a resident model.
 *
 * @param props Reactive control inputs.
 *
 * @returns Activity detail for the model row.
 */
export function ModelDetails(props: PhaseProps): JSX.Element {
  const locale = useContext(Locale);

  const { t } = locale;

  return (
    <div class="activity compact num">
      <div class="row">
        <Phase item={props.item} />

        <Show when={props.item.generating}>
          <strong class="speed">{rate(props.item.speed, locale.language)}</strong>

          <span class="muted">
            {t('activity.tokens', { count: number(props.item.generated, locale.language) })}

            {props.item.elapsed === null ? '' : ` · ${number(props.item.elapsed, locale.language)} s`}
          </span>
        </Show>
      </div>

      <details>
        <summary>{t('activity.details')}</summary>

        <div class="field-list">
          <FieldRow
            label={t('activity.requests')}
            value={t('activity.counts', {
              active: props.item.active,
              waiting: props.item.waiting,
            })}
          />

          <FieldRow label={t('activity.input')} value={number(props.item.prompt, locale.language)} />

          <FieldRow label={t('activity.output')} value={number(props.item.generated, locale.language)} />

          <Show when={props.item.elapsed !== null}>
            <FieldRow label={t('activity.elapsed')} value={`${number(props.item.elapsed, locale.language)} s`} />
          </Show>
        </div>
      </details>
    </div>
  );
}

/**
 * Explains unavailable per-model activity.
 *
 * @param props Reactive control inputs.
 *
 * @returns A localized notice when needed.
 */
export function DetailNotice(props: DetailNoticeProps): JSX.Element {
  const { t } = useContext(Locale);

  const isLimited = () => props.error === 'unauthorized' || props.error === 'forbidden';

  return (
    <Show when={props.error}>
      <span class="compact muted">{isLimited() ? t('activity.limited') : t('activity.unavailable')}</span>
    </Show>
  );
}

/**
 * Presents live server activity at the requested density.
 *
 * @param props Reactive control inputs.
 *
 * @returns Server summary for the panel or Work Status.
 */
export function Summary(props: SummaryProps): JSX.Element {
  const locale = useContext(Locale);

  const { t } = locale;

  const current = createMemo(() => props.sample.models.find((item) => item.generating)
    ?? props.sample.models.find((item) => item.active || item.prefilling || item.waiting));

  return (
    <div class="activity compact">
      <Show when={props.compact}>
        <Show
          fallback={(
            <Show when={!props.sample.active && !props.sample.waiting}>
              <strong class="mono truncate" title={props.sample.loaded?.[0]}>{props.sample.loaded?.[0]}</strong>
            </Show>
          )}
          when={current()}>
          {(item) => (
            <div class="row current-model">
              <strong class="mono truncate" title={item().id}>{item().id}</strong>

              <Show fallback={<Phase item={item()} />} when={item().generating}>
                <span class="muted num">{t('activity.tokens', { count: number(item().generated, locale.language) })}</span>
              </Show>
            </div>
          )}
        </Show>

        <SpeedTrace compact sample={props.sample} />

        <Show when={props.sample.memory === null ? undefined : { bytes: props.sample.memory }}>
          {(memory) => (
            <div class="row num">
              <span class="muted">{t('models.memory')}</span>

              <Meter label={t('models.memory')} value={props.sample.limit ? memory().bytes / props.sample.limit * 100 : null} />

              <span>{gib(memory().bytes, locale.language)}</span>
            </div>
          )}
        </Show>
      </Show>

      <FieldRow
        label={t('activity.requests')}
        value={t('activity.counts', {
          active: props.sample.active,
          waiting: props.sample.waiting,
        })}
      />

      <FieldRow label={t('activity.average')} value={rate(props.sample.average, locale.language)} />

      <Show when={!props.compact}>
        <FieldRow label={t('activity.prefill')} value={rate(props.sample.prefill, locale.language)} />

        <FieldRow label={t('activity.cache')} value={props.sample.cache === null ? '—' : `${number(props.sample.cache, locale.language)} %`} />
      </Show>

      <Show when={props.compact}><DetailNotice error={props.sample.detailError} /></Show>
    </div>
  );
}

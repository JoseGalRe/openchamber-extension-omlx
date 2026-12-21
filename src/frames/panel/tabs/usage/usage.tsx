import { createEffect, createMemo, createSignal, For, mapArray, Show, untrack, useContext } from 'solid-js';

import { DetailNotice, ModelDetails, rate } from 'frames/components/activity/activity.tsx';
import { gib } from 'frames/components/memory/memory.tsx';
import { Meter } from 'frames/components/meter/meter.tsx';
import { Locale } from 'frames/locale/locale.ts';
import { createActivity, createActivityReader } from 'frames/monitor/monitor.ts';
import { periods } from 'omlx/usage/usage.ts';

import type { ChartProps, Row, UsageProps } from './usage.types.ts';
import type { Result } from 'omlx/client/client.types.ts';
import type { Period, Usage } from 'omlx/usage/usage.types.ts';
import type { JSX } from '@solidjs/web';

function Chart(props: ChartProps): JSX.Element {
  const locale = useContext(Locale);

  const { t } = locale;

  const format = (value: number) => value.toLocaleString(locale.language, { maximumFractionDigits: 1 });
  const peak = createMemo(() => Math.max(...props.data.buckets.map((item) => item.output)));
  const isDaily = () => props.data.buckets.length === 7;
  const interval = () => t(isDaily() ? 'usage.daily' : (props.data.utc ? 'usage.utc' : 'usage.hourly'));
  const dates = () => isDaily() ? `${props.data.start} – ${props.data.buckets.at(-1)?.label}` : props.data.start;

  return (
    <>
      <div class="row compact muted">
        <span>{`${dates()} · ${interval()}`}</span>

        <span>{`${t('activity.input')}: ${format(props.data.input)}`}</span>
      </div>

      <Show when={props.data.dropped}>
        <span class="usage-warning" role="status">{t('usage.dropped', { count: props.data.dropped })}</span>
      </Show>

      <Show fallback={<span class="muted">{t('usage.empty')}</span>} when={props.data.requests}>
        <div class="row">
          <strong>{`${t('activity.output')}: ${format(props.data.output)}`}</strong>

          <span>{`${t('activity.requests')}: ${format(props.data.requests)}`}</span>
        </div>

        <div aria-label={`${t('activity.output')} · ${interval()}`} class="usage-chart compact muted" role="img">
          <div class="usage-scale">
            <span>{format(peak())}</span>

            <span>0</span>
          </div>

          <div class="usage-bars">
            <For each={props.data.buckets}>
              {(item) => (
                <span
                  style={{ height: `${peak() ? 100 * item.output / peak() : 0}%` }}
                  title={`${item.label} · ${t('activity.tokens', { count: format(item.output) })}`}
                />
              )}
            </For>
          </div>

          <div class="usage-axis">
            <For each={props.data.buckets}>
              {(item, index) => (
                <span>{isDaily() ? item.label.slice(8) : (index() % 6 === 0 ? item.label.slice(0, 2) : '')}</span>
              )}
            </For>
          </div>
        </div>

        <div class="usage-metrics">
          <span>
            {t('activity.average')}

            <strong>{rate(props.data.generation, locale.language)}</strong>
          </span>

          <span>
            {t('activity.prefill')}

            <strong>{rate(props.data.prefill, locale.language)}</strong>
          </span>

          <span>
            {t('activity.cache')}

            <strong>{props.data.cache === null ? '—' : `${format(props.data.cache)} %`}</strong>
          </span>
        </div>

        <Show when={props.data.models.length}>
          <details>
            <summary>{t('usage.models')}</summary>

            <For each={props.data.models}>
              {(item) => (
                <div class="usage-model">
                  <div class="row">
                    <strong class="mono truncate" title={item.id}>{item.id}</strong>

                    <span>
                      {t('activity.tokens', { count: format(item.output) })}

                      {` · ${t('activity.requests')}: ${format(item.requests)}`}
                    </span>
                  </div>

                  <Meter label={item.id} value={props.data.output ? 100 * item.output / props.data.output : null} />
                </div>
              )}
            </For>
          </details>
        </Show>

        <details>
          <summary>{t('usage.buckets')}</summary>

          <table>
            <thead>
              <tr>
                <th>{interval()}</th>

                <th>{t('activity.output')}</th>

                <th>{t('activity.requests')}</th>
              </tr>
            </thead>

            <tbody>
              <For each={props.data.buckets}>
                {(item) => (
                  <tr>
                    <th scope="row">{item.label}</th>

                    <td>{format(item.output)}</td>

                    <td>{format(item.requests)}</td>
                  </tr>
                )}
              </For>
            </tbody>
          </table>
        </details>
      </Show>
    </>
  );
}

/**
 * Compare live servers and inspect one server's calendar history without changing the panel target.
 *
 * @param props Connections, initial selection and authenticated readers.
 *
 * @returns A responsive overview with independent failure states.
 */
export function UsageTab(props: UsageProps): JSX.Element {
  const locale = useContext(Locale);
  const read = createActivityReader(untrack(() => props.api.activity));

  const { t } = locale;

  const [id, setId] = createSignal(untrack(() => props.initialId));
  const [range, setRange] = createSignal<Period>('today');
  const [history, setHistory] = createSignal<Result<Usage>>();

  const rows = mapArray(() => props.servers, (server): Row => ({ server, ...createActivity(read, () => server) }));
  const selected = createMemo(() => rows().find((row) => row.server.id === id()) ?? rows()[0]);
  const online = () => rows().filter((row) => row.sample()).length;

  createEffect(() => [selected()?.server, range()] as const, ([server, period]) => {
    setHistory(undefined);

    if (!server?.hasKey) {
      return undefined;
    }

    const target = server;

    let isStopped = false;
    let serial = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function refresh() {
      const current = ++serial;

      clearTimeout(timer);

      if (document.hidden) {
        return;
      }

      const result = await props.api.usage(target, period);

      if (isStopped || current !== serial) {
        return;
      }

      setHistory(result);

      if (period !== 'yesterday' && !result.error) {
        timer = setTimeout(refresh, 60_000);
      }
    }

    document.addEventListener('visibilitychange', refresh);
    void refresh();

    return () => {
      isStopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  });

  function serverRow(row: Row) {
    const { issue, sample, server } = row;

    const memory = createMemo(() => {
      const data = sample();

      if (!data?.limit || data.memory === null) {
        return null;
      }

      return {
        label: `${gib(data.memory, locale.language)} / ${gib(data.limit, locale.language)}`,
        percent: Math.floor(100 * data.memory / data.limit),
      };
    });

    return (
      <button
        aria-pressed={selected() === row ? 'true' : 'false'}
        class="usage-server"
        onClick={() => setId(server.id)}
        title={server.origin}
        type="button">
        <span>
          <strong class="truncate">{server.name}</strong>

          <Show when={sample()}>
            <span class="row-start compact">
              <span class="dot" data-tone={sample()?.detailError ? 'warning' : 'success'} />

              {t(sample()?.detailError ? 'server.limited' : 'server.online')}
            </span>
          </Show>
        </span>

        <Show
          fallback={(
            <span class="usage-issue muted">
              <Show fallback={t(server.hasKey ? 'common.reading' : 'settings.public')} when={issue()}>
                {(problem) => <span>{t(`error.${problem()}`)}</span>}
              </Show>
            </span>
          )}
          when={sample()}>
          {(data) => (
            <>
              <span>
                <span>{t('usage.active', { count: data().active })}</span>

                <span class={data().waiting ? 'usage-warning' : 'muted'}>{t('usage.queued', { count: data().waiting })}</span>
              </span>

              <span class="usage-memory muted compact">
                <Show fallback={t('activity.no-data')} when={memory()}>
                  {(value) => (
                    <>
                      {value().label}

                      <Meter label={t('models.memory')} tone={value().percent >= 90 ? 'warning' : 'primary'} value={value().percent} />
                    </>
                  )}
                </Show>
              </span>

              <span class="usage-rate">
                <strong>{rate(data().history.at(-1)?.speed ?? null, locale.language)}</strong>

                <span class="muted compact">{t('usage.loaded', { count: data().loaded?.length ?? '—' })}</span>
              </span>

              <Show when={memory()}>
                {(value) => (
                  <Show when={value().percent >= 90}>
                    <span class="usage-issue usage-warning compact">
                      {t('usage.pressure', { name: server.name, percent: value().percent })}
                    </span>
                  </Show>
                )}
              </Show>
            </>
          )}
        </Show>
      </button>
    );
  }

  return (
    <div class="usage num">
      <div class="row">
        <strong>{t('settings.servers')}</strong>

        <span class="muted compact">{t('usage.online', { count: online(), total: rows().length })}</span>
      </div>

      <div class="inventory"><For each={rows()}>{serverRow}</For></div>

      <Show when={selected()}>
        {(row) => (
          <>
            <div class="row usage-heading">
              <strong>{t('usage.history', { name: row().server.name })}</strong>

              <div class="usage-period">
                <For each={periods}>
                  {(period) => (
                    <button aria-pressed={range() === period ? 'true' : 'false'} onClick={() => setRange(period)} type="button">
                      {t(period === '7d' ? 'usage.week' : `usage.${period}`)}
                    </button>
                  )}
                </For>
              </div>
            </div>

            <Show
              fallback={(
                <span class="muted" role="status">{t(row().server.hasKey ? 'common.reading' : 'error.missing-key')}</span>
              )}
              when={history()}>
              {(result) => (
                <>
                  <Show when={result().error}>
                    {(error) => (
                      <span class="muted" role="status">
                        {t(error() === 'forbidden' || error() === 'unauthorized' ? 'usage.permission' : `error.${error()}`)}
                      </span>
                    )}
                  </Show>

                  <Show when={result().value}>
                    {(data) => (
                      <Show
                        fallback={<span class="muted">{t(data().enabled ? 'usage.unavailable' : 'usage.recording')}</span>}
                        when={data().enabled && data().available}>
                        <Chart data={data()} />
                      </Show>
                    )}
                  </Show>
                </>
              )}
            </Show>

            <Show when={row().sample()}>
              {(data) => (
                <details>
                  <summary>
                    {t('usage.requests', { name: row().server.name })}

                    {' · '}

                    {t('activity.counts', { active: data().active, waiting: data().waiting })}
                  </summary>

                  <DetailNotice error={data().detailError} />

                  <For each={data().models.filter((item) => item.active || item.waiting)} keyed={(item) => item.id}>
                    {(item) => (
                      <div class="usage-model">
                        <strong class="mono truncate" title={item().id}>{item().id}</strong>

                        <ModelDetails item={item()} />

                        <For each={item().requests}>
                          {(request) => (
                            <div class="row compact">
                              <span>
                                {t('activity.generating')}

                                {` · ${rate(request.speed, locale.language)}`}
                              </span>

                              <span>
                                {t('activity.tokens', { count: request.generated ?? '—' })}

                                {` · ${request.elapsed ?? '—'} s`}
                              </span>
                            </div>
                          )}
                        </For>
                      </div>
                    )}
                  </For>
                </details>
              )}
            </Show>
          </>
        )}
      </Show>
    </div>
  );
}

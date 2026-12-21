import { createEffect, createMemo, createSignal, For, Show, useContext } from 'solid-js';

import { DetailNotice, ModelDetails, SpeedTrace, Summary } from 'frames/components/activity/activity.tsx';
import { Button } from 'frames/components/button/button.tsx';
import { ConfirmRow } from 'frames/components/confirm-row/confirm-row.tsx';
import { Memory } from 'frames/components/memory/memory.tsx';
import { Section } from 'frames/components/section/section.tsx';
import { Locale } from 'frames/locale/locale.ts';
import { canChange } from 'omlx/models/models.ts';

import type { Choice, ModelRowProps, ModelsProps } from './models.types.ts';
import type { Model } from 'omlx/models/models.types.ts';
import type { JSX } from '@solidjs/web';

/**
 * Shows server throughput, a unified inventory and inline model confirmations.
 *
 * @param props Reactive control inputs.
 *
 * @returns Inventory and live activity.
 */
export function ModelsTab(props: ModelsProps): JSX.Element {
  const locale = useContext(Locale);

  const { t } = locale;

  const [choice, setChoice] = createSignal<Choice | null>(null);

  const view = createMemo(() => {
    const data = props.sample;

    if (!data) {
      return props.view;
    }

    return {
      ...props.view,
      active: data.active + data.waiting + data.loading,
      limit: data.limit ?? props.view.limit,
      memory: data.memory ?? props.view.memory,
    };
  });

  const resident = createMemo(() => {
    return props.sample?.loaded ? new Set(props.sample.loaded) : undefined;
  });

  const running = createMemo(() => {
    return new Map(props.sample?.models
      .filter((item) => item.active || item.waiting || item.generating || item.prefilling)
      .map((item) => [item.id, item]));
  });

  const isLoaded = (item: Model) => resident()?.has(item.id) ?? item.loaded;

  const inventory = createMemo(() => {
    const active: Model[] = [];

    const idle: Model[] = [];

    const disk: Model[] = [];

    for (const item of props.view.models) {
      if (!isLoaded(item)) {
        disk.push(item);
      } else if (running().has(item.id)) {
        active.push(item);
      } else {
        idle.push(item);
      }
    }

    return [...active, ...idle, ...disk];
  });

  const count = () => t('models.in-memory', { loaded: resident()?.size ?? props.view.loaded, total: props.view.total });

  // An external load must never turn a pending load confirmation into an unload.
  const confirmation = createMemo(() => {
    const selected = choice();

    if (!selected || props.disabled || !props.view.models.includes(selected.item)) {
      return null;
    }

    const isResident = isLoaded(selected.item);

    const isUnload = selected.command.action === 'unload';

    return isResident === isUnload && canChange(view(), { ...selected.item, loaded: isResident })
      ? selected
      : null;
  });

  createEffect(confirmation, (current) => {
    if (!current) {
      setChoice(null);
    }
  });

  function ModelRow(row: ModelRowProps) {
    const action = () => isLoaded(row.item) ? 'unload' : 'load';
    const label = () => t(`models.${action()}`);
    const isDisabled = () => props.disabled || !canChange(view(), { ...row.item, loaded: isLoaded(row.item) });

    function description(): string {
      if (row.item.loading) {
        return t('models.loading');
      }

      if (row.item.pinned) {
        return t('models.pinned');
      }

      if (!row.item.actionable) {
        return t('models.restricted');
      }

      if (row.item.id === props.view.defaultModel) {
        return t('models.default');
      }

      return '';
    }

    return (
      <div class="model-row" data-loaded={String(isLoaded(row.item))}>
        <div class="model-head">
          <div>
            <strong class="mono truncate" title={row.item.id}>{row.item.id}</strong>

            <div class="model-meta muted compact">
              <span class="row-start">
                <Show when={isLoaded(row.item)}><span class="dot" data-tone="success" /></Show>

                {isLoaded(row.item) ? t('models.resident') : t('models.disk')}
              </span>

              <Show when={description()}>{(text) => <span>{text()}</span>}</Show>

              <Show when={row.item.context}>
                {(size) => <span>{t('models.context', { size: size().toLocaleString(locale.language) })}</span>}
              </Show>
            </div>
          </div>

          <Button
            ariaLabel={`${label()} ${row.item.id}`}
            disabled={isDisabled() || confirmation()?.item === row.item}
            label={label()}
            onClick={() => setChoice({
              command: { action: action(), id: row.item.id, origin: props.view.origin },
              item: row.item,
            })}
            size="sm"
            variant="outline"
          />
        </div>

        <Show when={running().get(row.item.id)}>
          {(item) => <ModelDetails item={item()} />}
        </Show>

        <Show when={confirmation()?.item === row.item && confirmation()}>
          {(current) => (
            <ConfirmRow
              confirmLabel={label()}
              confirmVariant={isLoaded(row.item) ? 'destructive' : 'default'}
              message={t(`models.confirm-${action()}`, { id: row.item.id, server: props.view.origin })}
              onCancel={() => setChoice(null)}
              onConfirm={() => {
                const { command } = current();

                setChoice(null);
                props.change(command);
              }}
            />
          )}
        </Show>
      </div>
    );
  }

  return (
    <div>
      <div class="model-overview">
        <SpeedTrace sample={props.sample} />

        <div class="activity">
          <Show when={view().limit > 0}><Memory compact view={view()} /></Show>

          <Show when={props.sample}>{(sample) => <Summary sample={sample()} />}</Show>
        </div>
      </div>

      <DetailNotice error={props.sample?.detailError ?? null} />

      <Section action={<span class="num muted">{count()}</span>} id="models.inventory" summary={count()} title={t('common.models')}>
        <div class="inventory">
          <For each={inventory()} fallback={<span class="model-row muted compact">{t('models.empty')}</span>}>
            {(item) => <ModelRow item={item} />}
          </For>
        </div>
      </Section>
    </div>
  );
}

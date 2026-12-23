import { createEffect, createMemo, createSignal, For, Show, useContext } from 'solid-js';

import { DetailNotice, ModelDetails, SpeedTrace, Summary } from 'frames/components/activity/activity.tsx';
import { Button } from 'frames/components/button/button.tsx';
import { ConfirmRow } from 'frames/components/confirm-row/confirm-row.tsx';
import { IconButton } from 'frames/components/icon-button/icon-button.tsx';
import { Memory } from 'frames/components/memory/memory.tsx';
import { Section } from 'frames/components/section/section.tsx';
import { Tabs } from 'frames/components/tabs/tabs.tsx';
import { Locale } from 'frames/locale/locale.ts';
import { canChange } from 'omlx/models/models.ts';

import { ChatDialog } from './chat/chat.tsx';

import type { Choice, ModelRowProps, ModelsProps } from './models.types.ts';
import type { ChatEdit } from 'omlx/generation/generation.types.ts';
import type { Model } from 'omlx/models/models.types.ts';
import type { JSX } from '@solidjs/web';

const PAGE_SIZE = 5;

const canConfigure = (item: Model) => item.chat || item.hidden === 'restorable';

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
  const [editing, setEditing] = createSignal('');
  const [drafts, setDrafts] = createSignal(new Map<string, ChatEdit>());

  const key = (model: Model) => {
    return `${props.server.id}:${props.server.revision}:${model.id}`;
  };

  const editingModel = createMemo(() => {
    return props.view.models.find((item) => canConfigure(item) && key(item) === editing());
  });

  function updateDraft(id: string, draft: ChatEdit | undefined) {
    setDrafts((current) => {
      const next = new Map(current);

      if (draft) {
        next.set(id, draft);
      } else {
        next.delete(id);
      }

      return next;
    });
  }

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
  const hiddenCount = createMemo(() => props.view.models.filter((model) => model.hidden).length);
  const [filter, setFilter] = createSignal('visible');
  const isHidden = () => filter() === 'hidden' && hiddenCount() > 0;

  const inventory = createMemo(() => {
    const active: Model[] = [];

    const idle: Model[] = [];

    const disk: Model[] = [];

    for (const item of props.view.models) {
      if (Boolean(item.hidden) !== isHidden()) {
        continue;
      }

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
  const pages = createMemo(() => Math.max(1, Math.ceil(inventory().length / PAGE_SIZE)));
  const [page, setPage] = createSignal<number>((previous = 1) => Math.min(previous, pages()));

  const visible = createMemo(() => {
    const start = (page() - 1) * PAGE_SIZE;

    return inventory().slice(start, start + PAGE_SIZE);
  });

  function switchFilter(id: string) {
    setChoice(null);
    setFilter(id);
    setPage(1);
  }

  // An external load must never turn a pending load confirmation into an unload.
  const confirmation = createMemo(() => {
    const selected = choice();

    if (!selected || props.disabled || !visible().includes(selected.item)) {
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
    const hasDraft = () => drafts().has(key(row.item));

    const isCustom = () => Boolean(row.item.settings
      && (!row.item.settings.visible || Object.keys(row.item.settings.parameters).length > 0));

    function edit() {
      setChoice(null);
      setEditing(key(row.item));
    }

    function description(): string {
      if (row.item.loading) {
        return t('models.loading');
      }

      if (row.item.hidden) {
        return t(row.item.hidden === 'restorable' ? 'models.hidden' : 'models.hidden-restricted');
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

              <Show when={row.item.settings?.visible === false}><span>{t('chat.hidden')}</span></Show>

              <Show when={hasDraft()}><span>{t('chat.draft')}</span></Show>

              <Show when={row.item.context}>
                {(size) => <span>{t('models.context', { size: size().toLocaleString(locale.language) })}</span>}
              </Show>
            </div>
          </div>

          <div class="row-start">
            <Show when={canConfigure(row.item)}>
              <span class="model-settings" data-custom={String(isCustom() || hasDraft())}>
                <IconButton
                  disabled={props.busy}
                  label={t('chat.configure', { id: row.item.id })}
                  onClick={edit}>
                  <svg aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" viewBox="0 0 24 24">
                    <path
                      d="M9.5 2h5l.6 2.4 2 1.2 2.4-.6 2.4 4.2-1.8 1.7v2.2l1.8 1.7-2.4 4.2-2.4-.6-2 1.2-.6 2.4h-5
                      l-.6-2.4-2-1.2-2.4.6-2.4-4.2 1.8-1.7v-2.2L2.1 9.2 4.5 5l2.4.6 2-1.2z"
                      stroke-linejoin="round"
                    />

                    <circle cx="12" cy="12" r="3.5" />
                  </svg>
                </IconButton>
              </span>
            </Show>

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
        <Show when={hiddenCount() > 0}>
          <div class="model-scope inventory-filter">
            <Tabs
              activeId={isHidden() ? 'hidden' : 'visible'}
              items={[
                { id: 'visible', label: t('models.visible-count', { count: props.view.models.length - hiddenCount() }) },
                { id: 'hidden', label: t('models.hidden-count', { count: hiddenCount() }) },
              ]}
              onChange={switchFilter}
            />
          </div>
        </Show>

        <Show when={pages() > 1}>
          <nav aria-label={t('common.models')} class="row">
            <Button
              disabled={page() === 1}
              label={t('models.previous')}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              size="sm"
              variant="outline"
            />

            <span class="compact muted num" role="status">{t('models.page', { page: page(), pages: pages() })}</span>

            <Button
              disabled={page() === pages()}
              label={t('models.next')}
              onClick={() => setPage((current) => Math.min(pages(), current + 1))}
              size="sm"
              variant="outline"
            />
          </nav>
        </Show>

        <div class="inventory">
          <For each={visible()} fallback={<span class="model-row muted compact">{t('models.empty')}</span>} keyed={(item) => item.id}>
            {(item) => <ModelRow item={item()} />}
          </For>
        </div>
      </Section>

      <Show when={editingModel()}>
        {(model) => (
          <ChatDialog
            busy={props.busy}
            canApply={view().active === 0 && !props.disabled && !model().loading}
            canTest={isLoaded(model()) && !model().loading && view().active === 0 && !props.disabled}
            close={() => setEditing('')}
            configure={props.configure}
            draft={drafts().get(key(model()))}
            loaded={isLoaded(model())}
            model={model()}
            policy={props.policy}
            server={props.server}
            update={(draft) => updateDraft(key(model()), draft)}
          />
        )}
      </Show>
    </div>
  );
}

import { createMemo, createSignal, For, onCleanup, onSettled, Show, useContext } from 'solid-js';

import { Button } from 'frames/components/button/button.tsx';
import { ConfirmRow } from 'frames/components/confirm-row/confirm-row.tsx';
import { Meter } from 'frames/components/meter/meter.tsx';
import { createPagination, Pagination } from 'frames/components/pagination/pagination.tsx';
import { Select } from 'frames/components/select/select.tsx';
import { Tabs } from 'frames/components/tabs/tabs.tsx';
import { TextField } from 'frames/components/text-field/text-field.tsx';
import { Locale } from 'frames/locale/locale.ts';
import { isActive, taskKey } from 'omlx/library/library.ts';

import type { Bounds, LibraryProps, Review } from './library.types.ts';
import type { LibraryPage, LibraryRequest, Search, Transfer } from 'omlx/library/library.types.ts';
import type { Problem } from 'omlx/models/models.types.ts';
import type { JSX } from '@solidjs/web';
import type { Accessor } from 'solid-js';

const INITIAL: Search = { format: 'mlx', hub: 'hf', query: '', sort: 'trending' };
const LIMITS = ['minSize', 'maxSize', 'minParams', 'maxParams'] as const;

const LIMIT_LABELS = {
  maxParams: 'max-params',
  maxSize: 'max-size',
  minParams: 'min-params',
  minSize: 'min-size',
} as const;
const HUBS = { hf: 'Hugging Face', ms: 'ModelScope' };

function limitUnit(key: keyof Bounds) {
  return key.endsWith('Size') ? 2 ** 30 : 1e9;
}

function quantization(name: string) {
  return /(?:^|[-_.])((?:[2-68]|16)bits?|I?Q\d\w*)\b/i.exec(name)?.[1];
}

/**
 * Browse catalogs, monitor server-owned downloads and manage on-disk models.
 *
 * @param props Selected server, service bridge and inventory notification.
 *
 * @returns The three library views with inline confirmations.
 */
export function LibraryTab(props: LibraryProps): JSX.Element {
  const locale = useContext(Locale);
  const { t } = locale;
  const [tab, setTab] = createSignal('catalog');
  const [criteria, setCriteria] = createSignal<Search>(INITIAL);
  const [query, setQuery] = createSignal('');
  const [bounds, setBounds] = createSignal<Partial<Record<keyof Bounds, string>>>({});
  const [page, setPage] = createSignal<LibraryPage>();
  const [problem, setProblem] = createSignal<null | Problem>(null);
  const [review, setReview] = createSignal<Review>();
  const [message, setMessage] = createSignal<'rediscovered' | 'removed'>();
  const [reading, setReading] = createSignal(false);
  const [writing, setWriting] = createSignal(false);
  const [invalid, setInvalid] = createSignal(false);
  const [selection, setSelection] = createSignal('');

  const matches = createMemo(() => {
    const data = page();

    return data && 'matches' in data ? data.matches : undefined;
  });

  const tasks = createMemo(() => {
    const data = page();

    return data && 'tasks' in data ? data.tasks : undefined;
  });

  const detail = createMemo(() => {
    const data = page();

    return data && 'detail' in data ? data.detail : undefined;
  });

  const disk = createMemo(() => {
    const data = page();

    return data && 'disk' in data ? data.disk : undefined;
  });

  const pagination = createPagination(() => matches()?.length ?? tasks()?.length ?? disk()?.models.length);

  const chosen = createMemo(() => {
    return detail()?.variants.find((item) => item.revision === selection());
  });

  const locked = () => reading() || writing() || Boolean(review());
  const server = () => props.server.name;

  let timer: ReturnType<typeof setTimeout> | undefined;
  let serial = 0;
  let isWriting = false;
  let isDisposed = false;

  function size(bytes: null | number) {
    if (!bytes) {
      return t('library.unknown');
    }

    const unit = bytes >= 2 ** 30 ? 'GiB' : 'MiB';
    const value = bytes / (unit === 'GiB' ? 2 ** 30 : 2 ** 20);

    return value < 0.01
      ? `${bytes.toLocaleString(locale.language)} B`
      : `${value.toLocaleString(locale.language, { maximumFractionDigits: 2 })} ${unit}`;
  }

  function poll(items: Transfer[] | undefined) {
    clearTimeout(timer);

    if (!document.hidden && items?.some((task) => isActive(task))) {
      timer = setTimeout(() => void request({ tasks: true }, true), 2500);
    }
  }

  function apply(data: LibraryPage, input: LibraryRequest) {
    if ('tasks' in data) {
      const previous = new Set(tasks()?.filter((task) => task.status === 'completed').map((task) => taskKey(task)));

      if ('download' in input) {
        pagination.setPage(1);
      }

      setTab('tasks');
      poll(data.tasks);

      if (data.tasks.some((task) => task.status === 'completed' && !previous.has(taskKey(task)))) {
        props.changed();
      }
    }

    if ('detail' in data) {
      setSelection(data.detail.variants[0]?.revision ?? '');
    }

    if ('remove' in input || 'rediscover' in input) {
      setMessage('remove' in input ? 'removed' : 'rediscovered');
      props.changed();
    }

    setPage(data);
  }

  async function request(input: LibraryRequest, background = false) {
    if (isWriting) {
      return;
    }

    const current = ++serial;
    const isMutation = 'download' in input || 'task' in input || 'remove' in input || 'rediscover' in input;

    clearTimeout(timer);
    isWriting = isMutation;
    setWriting(isMutation);
    setReading(!background);
    setProblem(null);
    setMessage(undefined);

    if (!background && !isMutation) {
      setPage(undefined);
    }

    const result = await props.api.library(props.server, input);

    if (isDisposed || current !== serial) {
      return;
    }

    isWriting = false;
    setWriting(false);
    setReading(false);
    setReview(undefined);
    setProblem(result.error);

    if (result.value) {
      apply(result.value, input);
    } else if (isMutation) {
      setPage(undefined);
      setTab('task' in input || 'download' in input ? 'tasks' : 'disk');
    }
  }

  function open(id: string, filters = criteria()) {
    if (isWriting) {
      return;
    }

    if (id !== tab() || filters !== criteria()) {
      pagination.setPage(1);
    }

    setTab(id);
    setReview(undefined);
    setInvalid(false);

    if (id === 'catalog') {
      setCriteria(filters);
      void request({ search: filters });
    } else {
      void request(id === 'tasks' ? { tasks: true } : { disk: 'list' });
    }
  }

  function visibility() {
    clearTimeout(timer);

    if (!document.hidden && tab() === 'tasks' && !review()) {
      open('tasks');
    }
  }

  onSettled(() => {
    document.addEventListener('visibilitychange', visibility);
    open('catalog');
  });

  onCleanup(() => {
    isDisposed = true;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', visibility);
  });

  function ask(next: Review) {
    clearTimeout(timer);
    serial++;
    setReview(next);
  }

  function reset(hub: Search['hub']) {
    setBounds({});
    setQuery('');
    open('catalog', { ...INITIAL, hub });
  }

  function search() {
    const { format, hub, sort } = criteria();
    const next: Search = { format, hub, query: query().trim(), sort };

    if (hub === 'hf' && next.query) {
      for (const key of LIMITS) {
        const raw = bounds()[key]?.trim();

        if (!raw) {
          continue;
        }

        const value = Math.round(Number(raw.replace(',', '.')) * limitUnit(key));

        if (!Number.isSafeInteger(value) || value <= 0) {
          setInvalid(true);

          return;
        }

        next[key] = value;
      }

      if ((next.minSize ?? 0) > (next.maxSize ?? Infinity) || (next.minParams ?? 0) > (next.maxParams ?? Infinity)) {
        setInvalid(true);

        return;
      }
    }

    open('catalog', next);
  }

  function taskRow(task: Accessor<Transfer>) {
    const target = () => {
      return {
        hub: task().hub,
        id: task().id,
        repo: task().repo,
      };
    };

    const stop = () => ask({
      id: task().repo,
      input: { task: { ...target(), action: 'cancel' } },
      label: 'stop',
      message: 'stop-confirm',
      size: task().total,
    });

    return (
      <div class="model-row">
        <strong class="mono">{task().repo}</strong>

        <div class="row compact">
          <span class="muted">{HUBS[task().hub]}</span>

          <span class={{ 'error-text': task().status === 'failed' }}>{t(`library.${task().status}`)}</span>
        </div>

        <Show when={task().total > 0}>
          <div class="row compact num">
            <span>{`${task().received ? size(task().received) : '0 B'} / ${size(task().total)}`}</span>

            <span>{`${task().progress.toLocaleString(locale.language)} %`}</span>
          </div>

          <Meter label={task().repo} value={task().progress} />
        </Show>

        <div class="row">
          <span class="muted compact num">{task().speed > 0 && `${size(task().speed)}/s`}</span>

          <Show
            fallback={(
              <div class="row-start">
                <Button
                  ariaLabel={`${t('library.forget')} ${task().repo}`}
                  disabled={locked()}
                  label={t('library.forget')}
                  onClick={() => void request({ task: { ...target(), action: 'forget' } })}
                  size="sm"
                  variant="ghost"
                />

                <Show when={task().status !== 'completed'}>
                  <Button
                    ariaLabel={`${t('library.retry')} ${task().repo}`}
                    disabled={locked()}
                    label={t('library.retry')}
                    onClick={() => void request({ task: { ...target(), action: 'retry' } })}
                    size="sm"
                  />
                </Show>
              </div>
            )}
            when={isActive(task())}>
            <Button
              ariaLabel={`${t('library.stop')} ${task().repo}`}
              disabled={locked()}
              label={t('library.stop')}
              onClick={stop}
              size="sm"
              variant="outline"
            />
          </Show>
        </div>
      </div>
    );
  }

  return (
    <div class="library">
      <Tabs
        activeId={tab()}
        items={(['catalog', 'tasks', 'disk'] as const).map((id) => ({ id, label: t(`library.${id}`) }))}
        onChange={open}
      />

      <Show when={tab() === 'catalog' && !detail()}>
        <div>
          <div class="library-fields">
            <Select
              label={t('library.hub')}
              onChange={(id) => reset(id === 'ms' ? 'ms' : 'hf')}
              options={Object.entries(HUBS).map(([id, label]) => ({ id, label }))}
              value={criteria().hub}
            />

            <TextField label={t('library.query')} maxLength={200} onChange={setQuery} value={query()} />
          </div>

          <div class="row">
            <Button label={t('library.clear')} onClick={() => reset(criteria().hub)} size="sm" variant="ghost" />

            <Button disabled={locked()} label={t('library.search')} onClick={search} size="sm" />
          </div>
        </div>

        <details>
          <summary>{t('library.filters')}</summary>

          <div class="library-fields">
            <Select
              label={t('library.order')}
              onChange={(value) => setCriteria({
                ...criteria(),
                sort: value === 'created' || value === 'downloads' ? value : 'trending',
              })}
              options={(['trending', 'downloads', 'created'] as const).map((id) => ({ id, label: t(`library.${id}`) }))}
              value={criteria().sort}
            />

            <Select
              label={t('library.format')}
              onChange={(value) => setCriteria({ ...criteria(), format: value === 'gguf' || value === 'all' ? value : 'mlx' })}
              options={[
                { id: 'mlx', label: 'MLX' },
                { id: 'all', label: t('library.all') },
                ...(criteria().hub === 'hf' ? [{ id: 'gguf', label: 'GGUF' }] : []),
              ]}
              value={criteria().format}
            />

            <Show when={criteria().hub === 'hf'}>
              <For each={LIMITS}>
                {(key) => (
                  <TextField
                    label={t(`library.${LIMIT_LABELS[key]}`)}
                    maxLength={12}
                    onChange={(value) => setBounds({ ...bounds(), [key]: value })}
                    value={bounds()[key] ?? ''}
                  />
                )}
              </For>
            </Show>
          </div>
        </details>

        <Show when={invalid()}><span class="error-text" role="alert">{t('library.range')}</span></Show>
      </Show>

      <Show when={reading()}><span role="status">{t('common.reading')}</span></Show>

      <Show when={message()}>{(key) => <span role="status">{t(`library.${key()}`)}</span>}</Show>

      <Show when={problem()}>
        {(issue) => (
          <div class="row">
            <span class="error-text" role="alert">
              {['forbidden', 'missing-key', 'unauthorized'].includes(issue()) ? t('library.admin') : t(`error.${issue()}`)}
            </span>

            <Button label={t('library.refresh')} onClick={() => open(tab())} size="sm" />
          </div>
        )}
      </Show>

      <Show when={matches()}>
        {(items) => (
          <>
            <strong>{criteria().query ? t('library.results') : t('library.recommended', { server: server() })}</strong>

            <Pagination label={t('library.catalog')} pagination={pagination} />

            <div class="inventory">
              <For each={pagination.slice(items())} fallback={<span class="model-row muted">{t('library.empty')}</span>}>
                {(item) => (
                  <div class="model-row">
                    <div class="model-head">
                      <div>
                        <strong class="mono truncate" title={item.repo}>{item.repo}</strong>

                        <div class="model-meta muted compact">
                          <span>{size(item.size)}</span>

                          <Show when={item.params}><span>{`${Number(item.params) / 1e9}B`}</span></Show>

                          <span>{quantization(item.repo)}</span>
                        </div>
                      </div>

                      <Button
                        ariaLabel={`${t(item.installed ? 'library.installed' : 'library.detail')} ${item.repo}`}
                        label={t(item.installed ? 'library.installed' : 'library.detail')}
                        onClick={() => item.installed
                          ? open('disk')
                          : void request({ detail: { hub: item.hub, repo: item.repo } })}
                        size="sm"
                        variant="outline"
                      />
                    </div>
                  </div>
                )}
              </For>
            </div>
          </>
        )}
      </Show>

      <Show when={detail()}>
        {(data) => (
          <div class="library-detail">
            <div class="row">
              <Button disabled={locked()} label={t('library.back')} onClick={() => open(tab())} size="sm" variant="ghost" />

              <span class="muted">{HUBS[data().hub]}</span>
            </div>

            <strong class="mono">{data().repo}</strong>

            <Show when={data().updates.length > 0}>
              <strong>{t('library.changed')}</strong>

              <For each={data().updates}>{(name) => <span class="mono">{name}</span>}</For>
            </Show>

            <Show when={data().variants.length > 1 || data().variants[0]?.label !== data().repo}>
              <For each={data().variants}>
                {(variant) => (
                  <label class="row-start mono">
                    <input
                      checked={variant.revision === selection()}
                      disabled={locked()}
                      name="variant"
                      onChange={() => setSelection(variant.revision)}
                      type="radio"
                    />

                    {variant.label}
                  </label>
                )}
              </For>
            </Show>

            <Show fallback={<span role="alert">{t('library.unsupported')}</span>} when={chosen()}>
              {(choice) => (
                <>
                  <div class="row">
                    <span>{t('library.size')}</span>

                    <span>{size(choice().size)}</span>
                  </div>

                  <div class="row">
                    <span>{t('library.estimate')}</span>

                    <span>{size(data().size || choice().size)}</span>
                  </div>

                  <span class="muted compact">{t('library.memory')}</span>

                  <div class="row">
                    <span>{t('library.free')}</span>

                    <span>{size(data().free)}</span>
                  </div>

                  <Show
                    fallback={<span class="error-text" role="alert">{t('library.space', { server: server() })}</span>}
                    when={choice().size <= (data().free ?? Infinity)}>
                    <Button
                      disabled={locked()}
                      label={t('library.review')}
                      onClick={() => ask({
                        id: choice().label === data().repo ? data().repo : `${data().repo} · ${choice().label}`,
                        input: { download: { hub: data().hub, repo: data().repo, revision: choice().revision } },
                        label: 'download',
                        message: data().updates.length > 0 ? 'replace' : 'confirm',
                        size: choice().size,
                      })}
                      size="sm"
                    />
                  </Show>
                </>
              )}
            </Show>
          </div>
        )}
      </Show>

      <Show when={tasks()}>
        {(items) => (
          <>
            <Pagination disabled={locked()} label={t('library.tasks')} pagination={pagination} />

            <div class="inventory">
              <For
                each={pagination.slice(items())}
                fallback={<span class="model-row muted">{t('library.none')}</span>}
                keyed={taskKey}>
                {taskRow}
              </For>
            </div>

            <span class="muted compact">{t('library.transfers', { server: server() })}</span>

            <Button disabled={locked()} label={t('library.disk')} onClick={() => open('disk')} size="sm" variant="outline" />
          </>
        )}
      </Show>

      <Show when={disk()}>
        {(data) => (
          <>
            <div class="row">
              <strong>{t('library.free')}</strong>

              <span>{size(data().free)}</span>
            </div>

            <div class="row">
              <Button
                disabled={locked()}
                label={t('library.check')}
                onClick={() => void request({ disk: 'updates' })}
                size="sm"
                variant="outline"
              />

              <Button
                disabled={locked()}
                label={t('library.discover')}
                onClick={() => ask({ id: '', input: { rediscover: true }, label: 'discover', message: 'reload', size: 0 })}
                size="sm"
                variant="outline"
              />
            </div>

            <Show when={data().checked !== null}>
              <span role="status">
                {t('library.checked', { count: Number(data().checked), failed: data().failed, updates: data().updates.length })}
              </span>
            </Show>

            <Pagination disabled={locked()} label={t('library.disk')} pagination={pagination} />

            <div class="inventory">
              <For each={pagination.slice(data().models)} fallback={<span class="model-row muted">{t('library.no-files')}</span>}>
                {(item) => (
                  <div class="model-row" data-loaded={String(item.state === 'resident')}>
                    <strong class="mono truncate" title={item.name}>{item.name}</strong>

                    <div class="row muted compact">
                      <span>{t(`library.${item.state}`)}</span>

                      <span>{size(item.size)}</span>
                    </div>

                    <Show when={item.state === 'available'}>
                      <div class="row-start">
                        <Show when={item.repo && data().updates.includes(item.repo) && item.repo}>
                          {(repository) => (
                            <Button
                              ariaLabel={`${t('library.update')} ${item.name}`}
                              disabled={locked()}
                              label={t('library.update')}
                              onClick={() => void request({ detail: { hub: 'hf', repo: repository() } })}
                              size="sm"
                            />
                          )}
                        </Show>

                        <Button
                          ariaLabel={`${t('library.delete')} ${item.name}`}
                          disabled={locked()}
                          label={t('library.delete')}
                          onClick={() => ask({
                            id: item.name,
                            input: { remove: { id: item.id, revision: item.revision } },
                            label: 'delete',
                            message: 'remove',
                            size: item.size,
                          })}
                          size="sm"
                          variant="outline"
                        />
                      </div>
                    </Show>
                  </div>
                )}
              </For>
            </div>
          </>
        )}
      </Show>

      <Show when={review()}>
        {(current) => (
          <ConfirmRow
            busy={writing()}
            confirmLabel={t(`library.${current().label}`)}
            confirmVariant={current().label === 'delete' ? 'destructive' : 'default'}
            message={t(`library.${current().message}`, { id: current().id, server: server(), size: size(current().size) })}
            onCancel={() => {
              setReview(undefined);
              poll(tasks());
            }}
            onConfirm={() => void request(current().input)}
          />
        )}
      </Show>
    </div>
  );
}

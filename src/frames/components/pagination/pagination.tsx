import { createMemo, createSignal, Show, useContext } from 'solid-js';

import { Locale } from 'frames/locale/locale.ts';

import { Button } from '../button/button.tsx';

import type { PaginationProps, PaginationState } from './pagination.types.ts';
import type { JSX } from '@solidjs/web';
import type { Accessor } from 'solid-js';

const PAGE_SIZE = 5;

/**
 * Keep the selected page while inspecting a detail or waiting for a refresh.
 *
 * @param count Number of rows, or undefined while the list is temporarily unavailable.
 *
 * @returns Page controls and the corresponding slice of the inventory.
 */
export function createPagination(count: Accessor<number | undefined>): PaginationState {
  const pages = createMemo(() => {
    const total = count();

    return total === undefined ? 0 : Math.max(1, Math.ceil(total / PAGE_SIZE));
  });

  const [page, setPage] = createSignal<number>((previous = 1) => pages() ? Math.min(previous, pages()) : previous);

  function slice<T>(items: readonly T[]) {
    const start = (page() - 1) * PAGE_SIZE;

    return items.slice(start, start + PAGE_SIZE);
  }

  return { page, pages, setPage, slice };
}

/**
 * Navigate an inventory when it spans more than one page.
 *
 * @param props List name, page state and interaction lock.
 *
 * @returns Previous and next controls with a localized page announcement.
 */
export function Pagination(props: PaginationProps): JSX.Element {
  const { t } = useContext(Locale);

  function next() {
    const last = props.pagination.pages();

    props.pagination.setPage((current) => Math.min(last, current + 1));
  }

  return (
    <Show when={props.pagination.pages() > 1}>
      <nav aria-label={props.label} class="row">
        <Button
          disabled={props.disabled || props.pagination.page() === 1}
          label={t('models.previous')}
          onClick={() => props.pagination.setPage((current) => Math.max(1, current - 1))}
          size="sm"
          variant="outline"
        />

        <span class="compact muted num" role="status">
          {t('models.page', { page: props.pagination.page(), pages: props.pagination.pages() })}
        </span>

        <Button
          disabled={props.disabled || props.pagination.page() === props.pagination.pages()}
          label={t('models.next')}
          onClick={next}
          size="sm"
          variant="outline"
        />
      </nav>
    </Show>
  );
}

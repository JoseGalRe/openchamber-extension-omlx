import type { Accessor, Setter } from 'solid-js';

/**
 * Local pagination over a complete inventory.
 */
export type PaginationState = {
  /**
   * Current one-based page.
   */
  page: Accessor<number>;
  /**
   * Total pages in the current result.
   */
  pages: Accessor<number>;
  /**
   * Change the page or reset it for a new search.
   *
   * @param value Page number or updater for the current page.
   *
   * @example pagination.setPage(1)
   *
   * @returns The selected page.
   */
  setPage: Setter<number>;
  /**
   * Select the rows on the current page.
   *
   * @param items Complete ordered inventory.
   *
   * @example pagination.slice(models)
   *
   * @returns At most five rows.
   */
  slice: <T>(items: readonly T[]) => T[];
};

/**
 * Navigation above one paginated list.
 */
export type PaginationProps = {
  /**
   * Prevent navigating away from a pending confirmation.
   */
  disabled?: boolean;
  /**
   * Accessible name of the list being paged.
   */
  label: string;
  /**
   * State shared with the visible rows.
   */
  pagination: PaginationState;
};

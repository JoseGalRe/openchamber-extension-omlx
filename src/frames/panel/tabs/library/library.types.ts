import type { Api } from 'frames/api/api.types.ts';
import type { LibraryRequest, Search } from 'omlx/library/library.types.ts';
import type { ServerInfo } from 'omlx/servers/servers.types.ts';

/**
Library on the server selected in Settings.
 */
export type LibraryProps = {
  /**
  Authenticated frame bridge.
   */
  api: Pick<Api, 'library'>;
  /**
   * Reconcile Models after a disk change.
   *
   * @example changed()
   *
   * @returns Nothing.
   */
  changed: () => void;
  /**
  Selected server and revision.
   */
  server: ServerInfo;
};

/**
Optional limits expressed in GiB or billions of parameters.
 */
export type Bounds = Pick<Search, 'maxParams' | 'maxSize' | 'minParams' | 'minSize'>;

/**
Confirmation owned by a single library page.
 */
export type Review = {
  /**
  Human-readable model or task name.
   */
  id: string;
  /**
  Operation to send exactly once.
   */
  input: LibraryRequest;
  /**
  Action button.
   */
  label: 'delete' | 'discover' | 'download' | 'stop';
  /**
  Localized question.
   */
  message: 'confirm' | 'reload' | 'remove' | 'replace' | 'stop-confirm';
  /**
  Reviewed bytes.
   */
  size: number;
};

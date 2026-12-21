import type { Snapshot } from 'omlx/models/models.types.ts';

/**
 * Diagnostics for the selected server.
 */
export type ServerProps = {
  /**
   * Whether the displayed data predates a failed read.
   */
  stale: boolean;
  /**
   * Latest model inventory and server diagnostics.
   */
  view: Snapshot;
};

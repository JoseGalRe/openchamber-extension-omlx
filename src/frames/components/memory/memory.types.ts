import type { Snapshot } from 'omlx/models/models.types.ts';

/**
 * Model pool usage and display density.
 */
export type MemoryProps = {
  /**
   * Whether to use the compact presentation.
   */
  compact?: boolean;
  /**
   * Latest model inventory and server diagnostics.
   */
  view: Snapshot;
};

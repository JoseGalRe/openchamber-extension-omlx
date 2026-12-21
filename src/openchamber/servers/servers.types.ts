import type { Connection } from 'omlx/connection/connection.types.ts';
import type { Snapshot } from 'omlx/models/models.types.ts';
import type { ServerInfo, ServerInput, ServerRef } from 'omlx/servers/servers.types.ts';

/**
 * Exclusive writer of the local server and chat catalog tables.
 */
export type ServerStore = {
  /**
   * Releases the database handle.
   *
   * @example store.close()
   */
  close: () => void;
  /**
   * Private connection if the revision still matches.
   *
   * @param target Server ID and revision.
   *
   * @example store.connection(target)
   *
   * @returns Private connection if the revision still matches.
   */
  connection: (target: ServerRef) => Connection | null;
  /**
   * Connections without credentials.
   *
   * @example store.list()
   *
   * @returns Connections without credentials.
   */
  list: () => ServerInfo[];
  /**
   * Updates the catalog only for the inspected revision.
   *
   * @param target Server ID and revision.
   * @param view Latest successful inspection.
   *
   * @example store.publish(target, view)
   */
  publish: (target: ServerRef, view: Snapshot) => void;
  /**
   * Whether the matching connection was removed.
   *
   * @param target Server ID and revision.
   *
   * @example store.remove(target)
   *
   * @returns Whether the matching connection was removed.
   */
  remove: (target: ServerRef) => boolean;
  /**
   * Stored ID or a validation conflict.
   *
   * @param input Validated operation input.
   *
   * @example store.save(input)
   *
   * @returns Stored ID or a validation conflict.
   */
  save: (input: ServerInput) => 'duplicate' | 'invalid-origin' | 'replace-key' | 'stale' | number;
};

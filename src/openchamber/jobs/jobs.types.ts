import type { Command, Job, Problem } from 'omlx/models/models.types.ts';

/**
 * Tracks the latest accepted operation for one server.
 */
export type Jobs = {
  /**
   * Latest job or null before the first command.
   *
   * @example jobs.current()
   *
   * @returns Latest job or null before the first command.
   */
  current: () => Job | null;
  /**
   * Accepted job or null while busy.
   *
   * @param command Confirmed residency change.
   * @param run Operation to execute once.
   *
   * @example jobs.start(command, run)
   *
   * @returns Accepted job or null while busy.
   */
  start: (command: Command, run: () => Promise<null | Problem>) => Job | null;
};

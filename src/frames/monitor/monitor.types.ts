import type { Activity } from 'omlx/activity/activity.types.ts';
import type { Result } from 'omlx/client/client.types.ts';
import type { Problem } from 'omlx/models/models.types.ts';
import type { ServerInfo } from 'omlx/servers/servers.types.ts';

/**
 * Fetch a sample, skipping queued reads when the monitor stops or the document becomes hidden.
 *
 * @param server Connection to monitor.
 * @param isPaused Whether the reading is no longer needed.
 *
 * @returns The server response, or undefined for a skipped read.
 */
export type ActivityReader = (server: ServerInfo, isPaused: () => boolean) => Promise<Result<Activity> | undefined>;

/**
 * One sample of aggregate generation speed.
 */
export type Point = {
  /**
   * Sample timestamp in milliseconds.
   */
  at: number;
  /**
   * Generation speed in tokens per second.
   */
  speed: number;
};

/**
 * Most recent activity and bounded history for the current server.
 */
export type Sample = Activity & {
  /**
   * Up to sixty seconds of aggregate output, including observed idle samples.
   */
  history: Point[];
};

/**
 * Reactive readings owned by the mounted frame.
 */
export type Monitor = {
  /**
   * Latest polling error, if present.
   *
   * @example monitor.issue()
   *
   * @returns Latest polling error, if present.
   */
  issue: () => null | Problem;
  /**
   * Latest successful reading, if available.
   *
   * @example monitor.sample()
   *
   * @returns Latest successful reading, if available.
   */
  sample: () => Sample | undefined;
};

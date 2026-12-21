import type { Problem } from '../models/models.types.ts';

/**
 * Anonymous measurements for one current generation.
 */
type Generation = {
  /**
   * Seconds since generation started.
   */
  elapsed: null | number;
  /**
   * Tokens emitted so far.
   */
  generated: null | number;
  /**
   * Tokens per second.
   */
  speed: null | number;
};

/**
 * Aggregate counters for one active model.
 */
export type ModelActivity = {
  /**
   * Number of active requests.
   */
  active: number;
  /**
   * Seconds elapsed for a single generation.
   */
  elapsed: null | number;
  /**
   * Total generated tokens across current requests.
   */
  generated: null | number;
  /**
   * Requests generating output.
   */
  generating: number;
  /**
   * Stable identifier within the owning catalog.
   */
  id: string;
  /**
   * Requests processing their prompts.
   */
  prefilling: number;
  /**
   * Total input tokens across current requests.
   */
  prompt: null | number;
  /**
   * Individual measurements when a model runs concurrent generations.
   */
  requests?: Generation[] | undefined;
  /**
   * Generation speed in tokens per second.
   */
  speed: null | number;
  /**
   * Queued requests.
   */
  waiting: number;
};

/**
 * Server totals with optional administrative detail. Missing metrics remain null.
 */
export type Activity = {
  /**
   * Number of active requests.
   */
  active: number;
  /**
   * Mean generation speed in tokens per second.
   */
  average: null | number;
  /**
   * Cache efficiency in percent.
   */
  cache: null | number;
  /**
   * Reason per-model telemetry is missing.
   */
  detailError: null | Problem;
  /**
   * Model pool ceiling in bytes.
   */
  limit: null | number;
  /**
   * Resident model IDs reported by the server.
   */
  loaded: null | string[];
  /**
   * Number of models currently loading.
   */
  loading: number;
  /**
   * Memory used by the model pool in bytes.
   */
  memory: null | number;
  /**
   * Models reported by this source.
   */
  models: ModelActivity[];
  /**
   * Mean prompt processing speed in tokens per second.
   */
  prefill: null | number;
  /**
   * Queued requests.
   */
  waiting: number;
};

/**
 * Calendar ranges supported by the usage view.
 */
export type Period = '7d' | 'today' | 'yesterday';

/**
 * Counts for one hour or calendar day.
 */
export type Bucket = {
  /**
   * Calendar date or hour label in the chart's time zone.
   */
  label: string;
  /**
   * Generated tokens.
   */
  output: number;
  /**
   * Completed requests.
   */
  requests: number;
};

/**
 * Historical contribution from one model, including unloaded models.
 */
export type ModelUsage = {
  /**
   * Canonical model ID.
   */
  id: string;
  /**
   * Generated tokens.
   */
  output: number;
  /**
   * Completed requests.
   */
  requests: number;
};

/**
 * History for one connection, independent of the live activity sample.
 */
export type Usage = {
  /**
   * Whether the upstream recorder is available.
   */
  available: boolean;
  /**
   * Chronological chart series.
   */
  buckets: Bucket[];
  /**
   * Percentage of prompt tokens served from cache, if measured.
   */
  cache: null | number;
  /**
   * Requests dropped by the recorder since startup.
   */
  dropped: number;
  /**
   * Whether recording is enabled.
   */
  enabled: boolean;
  /**
   * Generated tokens per second.
   */
  generation: null | number;
  /**
   * Input tokens, including cache hits.
   */
  input: number;
  /**
   * Per-model counts for the entire range.
   */
  models: ModelUsage[];
  /**
   * Generated tokens.
   */
  output: number;
  /**
   * Uncached input tokens per second.
   */
  prefill: null | number;
  /**
   * Completed requests.
   */
  requests: number;
  /**
   * First calendar date on the server.
   */
  start: string;
  /**
   * Whether a clock change requires unambiguous UTC hour labels.
   */
  utc: boolean;
};

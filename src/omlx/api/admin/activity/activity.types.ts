/**
 * Per-request measurements used for model totals. Request identifiers stay private.
 */
type Generation = {
  /**
   * Duration of the current generation in seconds.
   */
  elapsed_seconds?: null | number | undefined;
  /**
   * Output tokens generated so far.
   */
  generated_tokens?: null | number | undefined;
  /**
   * Input tokens for this request.
   */
  prompt_tokens?: null | number | undefined;
  /**
   * Current generation throughput.
   */
  tokens_per_second?: null | number | undefined;
};

/**
 * Activity reported for one model.
 */
type ActiveModel = {
  /**
   * Executing requests on this model.
   */
  active_requests: number;
  /**
   * Measurements for requests generating output.
   */
  generating: Generation[];
  /**
   * Upstream model ID.
   */
  id: string;
  /**
   * Only the number of prompts being processed is used.
   */
  prefilling: unknown[];
  /**
   * Requests waiting for this model.
   */
  waiting_requests: number;
};

/**
 * Nested model list returned by the administrative endpoint.
 */
type ActiveModels = {
  /**
   * Empty when no model has activity to report.
   */
  models: ActiveModel[];
};

/**
 * Administrative detail available independently of aggregate server status.
 */
export type ServerActivity = {
  /**
   * Per-model request counters.
   */
  active_models: ActiveModels;
};

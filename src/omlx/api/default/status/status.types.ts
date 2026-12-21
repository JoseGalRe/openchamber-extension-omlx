/**
 * Minimum server status needed to decide whether a model can be changed.
 */
export type ServerStatus = {
  /**
   * Requests currently executing.
   */
  active_requests: number;
  /**
   * Models being loaded.
   */
  models_loading: number;
  /**
   * oMLX version reported by the server.
   */
  version: string;
  /**
   * Queued requests.
   */
  waiting_requests: number;
};

/**
 * Additional status fields consumed by the live monitor.
 */
export type Telemetry = ServerStatus & {
  /**
   * Mean generation throughput in tokens per second.
   */
  avg_generation_tps?: null | number | undefined;
  /**
   * Mean prompt processing throughput in tokens per second.
   */
  avg_prefill_tps?: null | number | undefined;
  /**
   * Cache efficiency in percent.
   */
  cache_efficiency?: null | number | undefined;
  /**
   * Model IDs currently in memory, when reported.
   */
  loaded_models?: string[] | undefined;
  /**
   * Maximum model memory in bytes.
   */
  model_memory_max?: null | number | undefined;
  /**
   * Current model memory in bytes.
   */
  model_memory_used?: null | number | undefined;
};

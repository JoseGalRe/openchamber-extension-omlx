/**
 * Public engine pool counters, independent of inventory permissions.
 */
type EnginePool = {
  /**
   * Memory occupied by models in bytes.
   */
  current_model_memory: number;
  /**
   * Model pool memory ceiling in bytes.
   */
  final_ceiling: number;
  /**
   * Number of resident models.
   */
  loaded_count: number;
  /**
   * Number of discovered models.
   */
  model_count: number;
};

/**
 * Fields consumed from a successful health probe.
 */
export type Health = {
  /**
   * Default model, if configured.
   */
  default_model: null | string;
  /**
   * Model pool availability.
   */
  engine_pool: EnginePool;
  /**
   * Readiness after startup has completed.
   */
  status: 'healthy';
};

import type { Result } from '../client/client.types.ts';
import type { Problem } from '../models/models.types.ts';
import type { Period, Usage } from '../usage/usage.types.ts';
import type { ServerActivity } from './admin/activity/activity.types.ts';
import type { Health } from './default/health/health.types.ts';
import type { ModelInventory, ModelList } from './default/models/models.types.ts';
import type { ServerStatus, Telemetry } from './default/status/status.types.ts';
import type { ZodMiniType } from 'zod/mini';

/**
 * Fixed JSON read with its credential policy and validated response projection.
 */
export type GetEndpoint<T> = {
  /**
   * API path relative to the stored origin.
   */
  readonly path: `/${string}`;
  /**
   * Whether the stored key is required or must be omitted.
   */
  readonly requiresKey: boolean;
  /**
   * Only the fields consumed by this operation.
   */
  readonly schema: ZodMiniType<T>;
};

/**
 * JSON operations in the default documentation group.
 */
type DefaultApi = {
  /**
   * Probe public readiness.
   *
   * @example await api.default.health()
   *
   * @returns Engine pool counters or a readiness failure.
   */
  health: () => Promise<Result<Health>>;
  /**
   * Read the visible catalog.
   *
   * @example await api.default.listModels()
   *
   * @returns Available model IDs and context metadata.
   */
  listModels: () => Promise<Result<ModelList>>;
  /**
   * Inspect residency and model flags.
   *
   * @example await api.default.listModelsStatus()
   *
   * @returns Detailed inventory or an upstream failure.
   */
  listModelsStatus: () => Promise<Result<ModelInventory>>;
  /**
   * Submit a load after the client has checked eligibility.
   *
   * @param id Model ID.
   *
   * @example await api.default.loadModel(id)
   *
   * @returns A failure or null pending a fresh residency check.
   */
  loadModel: (id: string) => Promise<null | Problem>;
  /**
   * Read the counters required for a model operation.
   *
   * @example await api.default.serverStatus()
   *
   * @returns Version and workload counters.
   */
  serverStatus: () => Promise<Result<ServerStatus>>;
  /**
   * Read the same status endpoint with live metrics.
   *
   * @example await api.default.telemetry()
   *
   * @returns Workload, memory and throughput measurements.
   */
  telemetry: () => Promise<Result<Telemetry>>;
  /**
   * Submit an unload after the client has checked eligibility.
   *
   * @param id Model ID.
   *
   * @example await api.default.unloadModel(id)
   *
   * @returns A failure or null pending a fresh residency check.
   */
  unloadModel: (id: string) => Promise<null | Problem>;
};

/**
 * Administrative reads that may require additional permissions.
 */
type AdminApi = {
  /**
   * Read current per-model activity.
   *
   * @example await api.admin.getServerActivity()
   *
   * @returns Model activity or a failure independent of server status.
   */
  getServerActivity: () => Promise<Result<ServerActivity>>;
  /**
   * Read calendar history.
   *
   * @param range Server calendar range.
   *
   * @example await api.admin.getUsage('today')
   *
   * @returns Normalized history or a public error.
   */
  getUsage: (range: Period) => Promise<Result<Usage>>;
};

/**
 * Service operations bound to one connection and cancellation signal.
 */
export type OmlxApi = {
  /**
   * Administrative endpoints.
   */
  readonly admin: AdminApi;
  /**
   * Public and Bearer-authenticated endpoints without an OpenAPI tag.
   */
  readonly default: DefaultApi;
};

import type { Result } from '../client/client.types.ts';
import type { LibraryPage, LibraryRequest } from '../library/library.types.ts';
import type { Problem } from '../models/models.types.ts';
import type { PolicyChange, Source, TuningChange } from '../policy/policy.types.ts';
import type { ProfileEdit } from '../profiles/profiles.types.ts';
import type { Period, Usage } from '../usage/usage.types.ts';
import type { ServerActivity } from './admin/activity/activity.types.ts';
import type { PolicyInventory } from './admin/policy/policy.types.ts';
import type { Lists } from './admin/profiles/profiles.types.ts';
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
 * Administrative operations that may require additional permissions.
 */
type AdminApi = {
  /**
   * Read throughput, accuracy and context benchmark status.
   *
   * @example await api.admin.benchmarks()
   *
   * @returns One activity result per benchmark type.
   */
  benchmarks: () => Promise<Result<boolean>[]>;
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
  /**
   * Read or change this server's library.
   *
   * @param input Validated operation.
   *
   * @example api.admin.library({ tasks: true })
   *
   * @returns A sanitized server view.
   */
  library: (input: LibraryRequest) => Promise<Result<LibraryPage>>;
  /**
   * Read the administrative model inventory.
   *
   * @example await api.admin.listPolicies()
   *
   * @returns Public fields needed to verify one model's settings.
   */
  listPolicies: () => Promise<Result<PolicyInventory>>;
  /**
   * Inspect named configurations and the server's snapshot contract.
   *
   * @param id Selected model ID.
   *
   * @example await api.admin.listProfiles('alpha')
   *
   * @returns Both collections or a public problem.
   */
  listProfiles: (id: string) => Promise<Result<Lists>>;
  /**
   * Read recommended sampling settings for reset review.
   *
   * @param id Canonical model ID.
   *
   * @example await api.admin.recommended('alpha')
   *
   * @returns Model recommendations or a public error.
   */
  recommended: (id: string) => Promise<Result<Record<string, unknown>>>;
  /**
   * Apply one reviewed settings snapshot.
   *
   * @param id Canonical model ID.
   * @param source Pasted recipe or factory reset.
   *
   * @example await api.admin.replaceSettings('alpha', 'reset')
   *
   * @returns A public error or null pending verification.
   */
  replaceSettings: (id: string, source: Source) => Promise<null | Problem>;
  /**
   * Change the next load's draft settings and check the unload response.
   *
   * @param change Reviewed tuning.
   * @param paths Private identifiers resolved at preflight.
   *
   * @example await api.admin.updateAcceleration(change, paths)
   *
   * @returns A failure or null pending independent verification.
   */
  updateAcceleration: (change: TuningChange, paths: Map<string, string>) => Promise<null | Problem>;
  /**
   * Send a partial administrative edit once.
   *
   * @param change Reviewed server settings.
   *
   * @example await api.admin.updatePolicy(change)
   *
   * @returns An error or null pending verification.
   */
  updatePolicy: (change: PolicyChange) => Promise<null | Problem>;
  /**
   * Send a reviewed profile or template request once.
   *
   * @param id Selected model ID.
   * @param edit Reviewed operation.
   *
   * @example await api.admin.updateProfile('alpha', edit)
   *
   * @returns A problem or null pending verification.
   */
  updateProfile: (id: string, edit: ProfileEdit) => Promise<null | Problem>;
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

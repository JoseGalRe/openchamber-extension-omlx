import type { ModelStatus } from 'omlx/api/default/models/models.types.ts';
import type { Generation, Sampling } from 'omlx/profiles/profiles.types.ts';
import type { Reasoning } from 'omlx/reasoning/reasoning.types.ts';

/**
 * Stored settings included only after oMLX has a configuration for a model.
 */
type StoredPolicy = {
  /**
   * Active profile at the time of the read.
   */
  active_profile_name?: null | string | undefined;
  /**
   * Private inputs for draft resolution, never forwarded to frames.
   */
  decoding?: Record<string, unknown> | undefined;
  /**
   * Stored overrides, excluding runtime limits and unsupported settings.
   */
  generation?: Generation | null | undefined;
  /**
   * Explicit server default, independent of oMLX's startup fallback.
   */
  is_default?: boolean | undefined;
  /**
   * Stored pin used by the reset diff.
   */
  is_pinned?: boolean | undefined;
  /**
   * Public alias or null for the canonical ID.
   */
  model_alias?: null | string | undefined;
  /**
   * Tool and reasoning overrides, excluding private template arguments.
   */
  reasoning?: null | Reasoning | undefined;
  /**
   * Whether a recipe or reset could change settings outside the review.
   */
  replacementBlock?: 'all' | 'reset' | undefined;
  /**
   * Whether an apply would reset additional settings.
   */
  restricted: boolean;
  /**
   * Supported generation overrides.
   */
  sampling: Sampling;
  /**
   * Per-model idle timeout in seconds.
   */
  ttl_seconds?: null | number | undefined;
};

/**
 * Administrative inventory row. Built-in entries may omit eligibility flags.
 */
export type PolicyModel = Pick<ModelStatus, 'id' | 'is_loading' | 'loaded' | 'model_type' | 'pinned'> & {
  /**
   * Target support reported by oMLX.
   */
  dflash_compatible?: boolean | undefined;
  /**
   * Whether the engine reported an attachment failure.
   */
  failed?: boolean | undefined;
  /**
   * Whether the server uses this model by default.
   */
  is_default: boolean;
  /**
   * Checkpoint type established by the server.
   */
  is_dflash_draft?: boolean | undefined;
  /**
   * Whether another model uses this one as an auxiliary.
   */
  is_helper?: boolean | undefined;
  /**
   * Whether public catalogs exclude this model.
   */
  is_hidden?: boolean | undefined;
  /**
   * Native capacity from the model configuration.
   */
  model_context_length?: null | number | undefined;
  /**
   * Private path of an identified draft checkpoint only.
   */
  path?: string | undefined;
  /**
   * Template support for preserving earlier reasoning.
   */
  preserve_thinking_default?: boolean | null | undefined;
  /**
   * Persisted overrides for this model.
   */
  settings?: StoredPolicy | undefined;
  /**
   * Detected reasoning default, if the template exposes a toggle.
   */
  thinking_default?: boolean | null | undefined;
};

/**
 * Validated subset of the administrative inventory.
 */
export type PolicyInventory = {
  /**
   * Models returned by the selected server.
   */
  models: PolicyModel[];
};

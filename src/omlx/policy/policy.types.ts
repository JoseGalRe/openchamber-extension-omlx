import type { Acceleration, Tuning } from '../acceleration/acceleration.types.ts';
import type { Generation, Library, ProfileEdit } from '../profiles/profiles.types.ts';
import type { Reasoning } from '../reasoning/reasoning.types.ts';

/**
 * Server settings and residency observed together for one chat model.
 */
export type Policy = {
  /**
   * Present when the server advertises DFlash compatibility information.
   */
  acceleration?: Acceleration | undefined;
  /**
   * Active model profile, if present.
   */
  active?: string | undefined;
  /**
   * API alias, independent of the canonical model ID.
   */
  alias: null | string;
  /**
   * Whether oMLX detected support for preserving reasoning in the template.
   */
  canPreserve?: true | undefined;
  /**
   * Current server-wide default, including a different model this edit could replace.
   */
  defaultModel: null | string;
  /**
   * Explicit overrides, absent when inherited or null for unsupported values.
   */
  generation?: Generation | null | undefined;
  /**
   * Present for models omitted from the server's public catalog.
   */
  hidden?: true | undefined;
  /**
   * Canonical inventory ID.
   */
  id: string;
  /**
   * Loaded only when the user opens the profile manager.
   */
  library?: Library | undefined;
  /**
   * Whether this model was in memory at review time.
   */
  loaded: boolean;
  /**
   * Native capacity reported by the model configuration, in tokens.
   */
  nativeContext?: number | undefined;
  /**
   * Whether the engine must keep this model resident.
   */
  pinned: boolean;
  /**
   * Tool and reasoning overrides, null when outside the supported ranges.
   */
  reasoning?: null | Reasoning | undefined;
  /**
   * Detected template default, absent if oMLX could not establish a toggle.
   */
  thinkingDefault?: boolean | undefined;
  /**
   * Idle timeout in seconds, or null to inherit the server setting.
   */
  ttl: null | number;
};

/**
 * A reviewed change to individual settings, acceleration or the model library.
 */
export type PolicyEdit = PolicyChange | TuningChange | {
  /**
   * Confirmed library change for the selected model.
   */
  edit: ProfileEdit;
  /**
   * Model owning this operation.
   */
  id: string;
};

/**
 * Read settings, edit individual fields or preview and apply a replacement.
 */
export type PolicyRequest = PolicyEdit | Replacement | {
  /**
   * Model to inspect without changing it.
   */
  id: string;
  /**
   * Include the model profiles and server templates.
   */
  profiles?: true | undefined;
};

/**
 * Either the model's own defaults or a pasted oMLX recipe.
 */
export type Source = 'reset' | {
  /**
   * Versioned compressed recipe text. Never persisted.
   */
  recipe: string;
};

/**
 * Preview against an observed policy or confirm the exact replacement reviewed by the user.
 */
export type Replacement = (PolicyChange & {
  /**
   * Source to re-evaluate before applying the confirmed changes.
   */
  source: Source;
}) | {
  /**
   * Target of a read-only preview.
   */
  id: string;
  /**
   * Settings visible before opening the preview.
   */
  original: Policy;
  /**
   * Source to evaluate without writing anything.
   */
  source: Source;
};

/**
 * Compare the reviewed state with the server immediately before applying the differences.
 */
export type PolicyChange = {
  /**
   * Desired settings, preserving identity and residency.
   */
  after: Policy;
  /**
   * State used to render the confirmation.
   */
  before: Policy;
};

/**
 * A separate write because changing DFlash can unload the model.
 */
export type TuningChange = {
  /**
   * Snapshot reviewed before confirmation.
   */
  before: Policy;
  /**
   * Only the DFlash controls may change in this request.
   */
  tuning: Tuning;
};

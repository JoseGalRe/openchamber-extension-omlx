import type { Preset } from 'omlx/profiles/profiles.types.ts';

/**
 * A fixed upstream write derived from a validated profile operation.
 */
export type ProfileWrite = {
  /**
   * Complete allowed generation overrides, if saving.
   */
  body?: string;
  /**
   * Method determined by the operation.
   */
  method: 'DELETE' | 'POST' | 'PUT';
  /**
   * Origin-relative admin path.
   */
  path: string;
};

/**
 * Lists read together before an operation.
 */
export type Lists = {
  /**
   * Whether snapshot application uses exactly the expected fields.
   */
  compatible: boolean;
  /**
   * Named model profiles.
   */
  profile: Preset[];
  /**
   * Shared server templates.
   */
  template: Preset[];
};

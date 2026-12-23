import type { PARAMETERS } from './profiles.ts';

/**
 * Generation parameters that can be reviewed and restored in the server editor.
 */
export type Sampling = Partial<Record<typeof PARAMETERS[number], number | undefined>>;

/**
 * Model overrides for the context window and generation parameters.
 */
export type Generation = Sampling & {
  /**
   * Configured context window in tokens, absent when inherited.
   */
  context?: number | undefined;
};

/**
 * Storage scope of a named generation configuration.
 */
export type Scope = 'profile' | 'template';

/**
 * Public projection of a model profile or server template.
 */
export type Preset = {
  /**
   * Display name on the server.
   */
  label: string;
  /**
   * Server identifier, unique within its scope.
   */
  name: string;
  /**
   * Whether the entry includes advanced settings or is advertised as a separate model.
   */
  restricted: boolean;
  /**
   * Supported generation settings only.
   */
  settings: Sampling;
  /**
   * Template that can overwrite this profile.
   */
  source: null | string;
  /**
   * Last modification reported by oMLX.
   */
  updated: string;
};

/**
 * Profiles belonging to the selected model and templates shared across the server.
 */
export type Library = {
  /**
   * Per-model entries.
   */
  profile: Preset[];
  /**
   * Whether applying a snapshot would reset additional fields.
   */
  restricted: boolean;
  /**
   * Fingerprint of the reviewed library, model and generation settings.
   */
  revision: string;
  /**
   * Current server generation values.
   */
  sampling: Sampling;
  /**
   * Server entries.
   */
  template: Preset[];
};

/**
 * Single explicitly confirmed library operation.
 */
export type ProfileEdit = {
  /**
   * Internal name of the entry.
   */
  name: string;
  /**
   * Version at review time.
   */
  revision: string;
  /**
   * Owner of the entry.
   */
  scope: Scope;
} & ({
  /**
   * Remove an existing configuration.
   */
  action: 'delete';
} | {
  /**
   * Save a new configuration or update an existing one in place.
   */
  action: 'create' | 'update';
  /**
   * Visible name.
   */
  label: string;
  /**
   * Complete set of supported overrides.
   */
  settings: Sampling;
} | {
  /**
   * Use an existing configuration.
   */
  action: 'apply';
});

import type { Library, Preset, ProfileEdit, Scope } from 'omlx/profiles/profiles.types.ts';

/**
 * Verified collection and model state owned by the server editor.
 */
export type ProfilesProps = {
  /**
   * Active model profile name.
   */
  active: string | undefined;
  /**
   * Return to refreshed model settings.
   *
   * @example back()
   *
   * @returns Nothing.
   */
  back: () => void;
  /**
   * Whether a request is pending.
   */
  busy: boolean;
  /**
   * Whether the latest activity sample permits changes.
   */
  canApply: boolean;
  /**
   * Model profiles and templates.
   */
  data: Library;
  /**
   * Selected model.
   */
  id: string;
  /**
   * Name of the selected server.
   */
  server: string;
  /**
   * Apply one reviewed operation.
   *
   * @param edit Validated edit or selection.
   *
   * @example submit(edit)
   *
   * @returns Nothing.
   */
  submit: (edit: ProfileEdit) => void;
};

/**
 * Row being compared, duplicated or edited.
 */
export type Selection = {
  /**
   * Selected row, absent for a new snapshot.
   */
  item?: Preset;
  /**
   * Profile or template collection.
   */
  scope: Scope;
};

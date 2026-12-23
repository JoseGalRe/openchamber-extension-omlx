import type { Acceleration, Tuning } from 'omlx/acceleration/acceleration.types.ts';

/**
 * Server-scoped DFlash editor with a parent-owned draft.
 */
export type AccelerationProps = {
  /**
   * Last verified target settings.
   */
  current: Acceleration;
  /**
   * Whether another operation is in progress.
   */
  disabled: boolean;
  /**
   * Current settings including pending edits.
   */
  draft: Tuning;
  /**
   * Whether general settings must be saved or discarded first.
   */
  locked: boolean;
  /**
   * Keep the pending settings in the dialog.
   *
   * @param next New draft.
   *
   * @example update(next)
   *
   * @returns Nothing.
   */
  update: (next: Tuning) => void;
};

/**
 * DFlash values to compare before submission or during recovery.
 */
export type ChangesProps = {
  /**
   * Requested or verified values.
   */
  after: Tuning;
  /**
   * Original server values.
   */
  before: Tuning;
};

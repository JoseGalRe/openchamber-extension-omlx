import type { Policy } from 'omlx/policy/policy.types.ts';
import type { Reasoning } from 'omlx/reasoning/reasoning.types.ts';

/**
 * Model-level defaults shared by all clients of the selected server.
 */
export type ReasoningProps = {
  /**
   * Last verified capabilities and values.
   */
  current: Policy;
  /**
   * Whether a pending or separate operation blocks these edits.
   */
  disabled: boolean;
  /**
   * Overrides being edited.
   */
  draft: Reasoning;
  /**
   * Merge changes into the latest draft in the parent dialog.
   *
   * @param next Only the overrides affected by this control.
   *
   * @example update({ tools: 4096 })
   *
   * @returns Nothing.
   */
  update: (next: Reasoning) => void;
};

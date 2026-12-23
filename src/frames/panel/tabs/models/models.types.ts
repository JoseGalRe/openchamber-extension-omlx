import type { ChatProps } from './chat/chat.types.ts';
import type { Sample } from 'frames/monitor/monitor.types.ts';
import type { Command, Model, Snapshot } from 'omlx/models/models.types.ts';

/**
 * Inventory, activity and model controls.
 */
export type ModelsProps = Pick<ChatProps, 'configure' | 'policy' | 'server'> & {
  /**
   * Block editing while the catalog is incomplete or a write is pending.
   */
  busy: boolean;
  /**
   * Submits a confirmed residency change.
   *
   * @param command Confirmed residency change.
   *
   * @example models.change(command)
   */
  change: (command: Command) => void;
  /**
   * Whether to block model changes.
   */
  disabled: boolean;
  /**
   * Latest live sample for the selected server.
   */
  sample: Sample | undefined;
  /**
   * Latest model inventory and server diagnostics.
   */
  view: Snapshot;
};

/**
 * Model and action captured when confirmation opens.
 */
export type Choice = {
  /**
   * Original requested action.
   */
  command: Command;
  /**
   * Model represented by this control.
   */
  item: Model;
};

/**
 * Inventory item represented by a single row.
 */
export type ModelRowProps = {
  /**
   * Model represented by this control.
   */
  item: Model;
};

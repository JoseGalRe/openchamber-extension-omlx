import type { Client } from 'omlx/client/client.types.ts';
import type { ChatEdit, NumericField } from 'omlx/generation/generation.types.ts';
import type { Model, Problem } from 'omlx/models/models.types.ts';
import type { ServerInfo } from 'omlx/servers/servers.types.ts';

/**
 * Inputs for the automatic provider editor.
 */
export type ChatProps = Omit<EditorProps, 'draft' | 'update'> & {
  /**
   * Whether the live server state allows reviewing a server edit.
   */
  canApply: boolean;
  /**
   * Whether the selected model is currently available for a tool check.
   */
  canTest: boolean;
  /**
   * Close this editor without discarding the model's draft.
   *
   * @example close()
   *
   * @returns Nothing.
   */
  close: () => void;
  /**
   * Submit a local edit or a confirmed tool probe.
   *
   * @param input Draft for the active model.
   * @param action Operation to perform.
   *
   * @example configure(edit, 'chat')
   *
   * @returns A localized problem code or null on success.
   */
  configure: (input: ChatEdit, action: 'chat' | 'probe') => Promise<null | Problem>;
  /**
   * Unsaved settings retained between openings.
   */
  draft: ChatEdit | undefined;
  /**
   * Residency from the latest activity sample or inventory.
   */
  loaded: boolean;
  /**
   * Read or update the selected model on oMLX.
   *
   * @param input Model selection or reviewed change.
   *
   * @example await policy({ id: 'alpha' })
   *
   * @returns Verified settings or an error.
   */
  policy: Client['policy'];
  /**
   * Selected connection and revision.
   */
  server: ServerInfo;
  /**
   * Replace or remove the current draft.
   *
   * @param next New settings or undefined to clear.
   *
   * @example update(edit)
   *
   * @returns Nothing.
   */
  update: (next: ChatEdit | undefined) => void;
};

/**
 * Shared state of the generation controls.
 */
export type EditorProps = {
  /**
   * Pending service action.
   */
  busy: boolean;
  /**
   * Unsaved local values.
   */
  draft: ChatEdit;
  /**
   * Selected catalog entry.
   */
  model: Model;
  /**
   * Replace the selected draft.
   *
   * @param next Updated model settings.
   *
   * @example update(next)
   *
   * @returns Nothing.
   */
  update: (next: ChatEdit) => void;
};

/**
 * One group of numeric model settings.
 */
export type FieldsProps = EditorProps & {
  /**
   * Keys in visual order.
   */
  keys: NumericField[];
};

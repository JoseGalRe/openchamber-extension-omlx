import type { Problem } from 'omlx/models/models.types.ts';
import type { ServerInfo, ServerInput, ServerRef } from 'omlx/servers/servers.types.ts';

/**
 * Connection list and editing actions.
 */
export type SettingsProps = {
  /**
   * Selected server ID in this frame.
   */
  active: number | undefined;
  /**
   * Whether another operation prevents changes.
   */
  busy: boolean;
  /**
   * Switch the panel to a stored connection without changing Work Status.
   *
   * @param server Connection chosen in the list.
   *
   * @example props.select(server)
   *
   * @returns Nothing.
   */
  select: (server: ServerInfo) => void;
  /**
   * Connections in stable ID order.
   */
  servers: ServerInfo[];
  /**
   * Failure code or null after saving or removing a server.
   *
   * @param input Validated operation input.
   *
   * @example settings.submit(input)
   *
   * @returns Failure code or null after saving or removing a server.
   */
  submit: (input: ServerInput | ServerRef) => Promise<null | Problem>;
};

/**
 * Inputs for creating or editing one connection.
 */
export type EditorProps = Editing & Pick<SettingsProps, 'busy' | 'submit'> & {
  /**
   * Closes the editor without saving.
   *
   * @example editor.cancel?.()
   */
  cancel: (() => void) | undefined;
};

/**
 * Active connection form, including creation.
 */
export type Editing = {
  /**
   * Server to edit or null for a new connection.
   */
  server: null | ServerInfo;
};

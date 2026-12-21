/**
 * Command arguments observed by the stable channel test double.
 */
export type RunCommand = (command: string, args: string[], options: CommandOptions) => Buffer | string;

/**
 * Standard input captured when invoking Git or the GitHub CLI.
 */
type CommandOptions = {
  /**
   * Serialized request or commit content.
   */
  input?: string;
};

/**
 * GitHub CLI result simulated by the release tests.
 */
export type ReleaseView = {
  /**
   * Failure to start the CLI.
   */
  error?: Error;
  /**
   * Process exit code, or null if the command did not exit normally.
   */
  status: null | number;
  /**
   * CLI diagnostic output.
   */
  stderr?: string;
  /**
   * Release metadata returned by the CLI.
   */
  stdout?: string;
};

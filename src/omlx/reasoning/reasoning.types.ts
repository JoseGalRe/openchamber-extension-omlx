/**
 * Explicit tool and reasoning overrides. Missing values inherit server behavior.
 */
export type Reasoning = {
  /**
   * Token budget, which oMLX can retain while the limit is off.
   */
  budget?: number | undefined;
  /**
   * Cache reasoning output for the next turn.
   */
  cache?: boolean | undefined;
  /**
   * Override the model template's reasoning mode.
   */
  enabled?: boolean | undefined;
  /**
   * Preserve reasoning in historical turns.
   */
  history?: boolean | undefined;
  /**
   * Use the configured budget during generation.
   */
  limited?: true | undefined;
  /**
   * Maximum tokens retained per tool result.
   */
  tools?: number | undefined;
};

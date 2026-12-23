/**
 * DFlash settings editable without exposing checkpoint paths.
 */
export type Tuning = {
  /**
   * Tokens per block, or the checkpoint default.
   */
  block: 4 | 8 | null;
  /**
   * Hidden auxiliary model ID, or no auxiliary.
   */
  draft: null | string;
  /**
   * Whether the next load requests DFlash.
   */
  enabled: boolean;
  /**
   * Weights per quantization group.
   */
  group: 32 | 64 | 128;
  /**
   * Weight bits at load time, or zero to disable quantization.
   */
  quant: 0 | 2 | 4 | 8;
  /**
   * Verification mode. Both legacy fixed modes disable adaptation.
   */
  verify: 'adaptive' | 'dflash' | 'off' | null;
};

/**
 * Server-confirmed options and restrictions for a single target.
 */
export type Acceleration = {
  /**
   * Identifiers resolved privately by the service at submission.
   */
  choices: string[];
  /**
   * Whether the server reported a drafter attachment error.
   */
  failed: boolean;
  /**
   * Why this target is read-only, if applicable.
   */
  issue: 'conflict' | 'incompatible' | 'unresolved' | null;
  /**
   * Fingerprint of the available auxiliary paths and current settings.
   */
  revision: string;
  /**
   * Observed options, without server filesystem paths.
   */
  tuning: Tuning;
};

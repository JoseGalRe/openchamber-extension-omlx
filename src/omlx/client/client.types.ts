import type { Activity } from '../activity/activity.types.ts';
import type { Command, Problem, Snapshot } from '../models/models.types.ts';
import type { Policy, PolicyRequest } from '../policy/policy.types.ts';
import type { Period, Usage } from '../usage/usage.types.ts';

/**
 * A validated response or a public problem code.
 */
export type Result<T> = {
  /**
   * A null error identifies a successful response.
   */
  error: null;
  /**
   * Validated payload on success.
   */
  value: T;
} | {
  /**
   * Failure code suitable for translation in the frame.
   */
  error: Problem;
  /**
   * Failed requests expose no upstream payload.
   */
  value: null;
};

/**
 * Internal settings read, including whether a reset would clear the server default.
 */
export type PolicyRead = Result<Policy> & {
  /**
   * Explicit persisted selection; absent for a runtime fallback or a failed read.
   */
  storedDefault?: boolean | undefined;
};

/**
 * Network operations bound to one stored oMLX connection.
 */
export type Client = {
  /**
   * Server counters and available per-model details.
   *
   * @param skipDetails Whether to skip the administrative endpoint.
   *
   * @example client.activity(false)
   *
   * @returns Server counters and available per-model details.
   */
  activity: (skipDetails: boolean) => Promise<Result<Activity>>;
  /**
   * Failure code or null after verifying residency.
   *
   * @param input Validated operation input.
   *
   * @example client.change(input)
   *
   * @returns Failure code or null after verifying residency.
   */
  change: (input: Command) => Promise<null | Problem>;
  /**
   * Normalized server and model status.
   *
   * @example client.inspect()
   *
   * @returns Normalized server and model status.
   */
  inspect: () => Promise<Result<Snapshot>>;
  /**
   * Inspect a model or apply a reviewed change after checking eligibility.
   *
   * @param input Model identity or expected and desired states.
   *
   * @example await client.policy({ id: 'alpha' })
   *
   * @returns Fresh settings or a safe failure.
   */
  policy: (input: PolicyRequest) => Promise<Result<Policy>>;
  /**
   * Read aggregate usage from the administrative history.
   *
   * @param range Server calendar range.
   *
   * @example await client.usage('today')
   *
   * @returns Validated history or an independent failure.
   */
  usage: (range: Period) => Promise<Result<Usage>>;
};

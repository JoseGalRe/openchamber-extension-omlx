import type { LocaleHost } from '../locale/locale.types.ts';

/**
 * Host capabilities used by Work Status.
 */
export type StatusProps = {
  /**
   * Frame-local SDK bridge.
   */
  readonly host: LocaleHost;
};

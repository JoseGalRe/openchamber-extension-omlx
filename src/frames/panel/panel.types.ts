import type { LocaleHost } from '../locale/locale.types.ts';
import type { SectionStorage } from '../sections/sections.types.ts';

/**
 * Host capabilities used by the panel and full page.
 */
export type PanelProps = {
  /**
   * Frame-local SDK bridge.
   */
  readonly host: LocaleHost;
  /**
   * Device preferences when advertised by the host.
   */
  readonly storage?: SectionStorage | undefined;
};

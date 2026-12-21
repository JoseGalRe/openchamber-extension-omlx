import type { ServiceHost } from '../api/api.types.ts';
import type { LocaleHost } from '../locale/locale.types.ts';
import type { SectionStorage } from '../sections/sections.types.ts';
import type { HostClient } from '@openchamber/sdk';

/**
 * Section header actions, navigation and frame sizing provided by OpenChamber.
 */
type StatusHost = Pick<HostClient, 'onDirectory' | 'onStatusControl' | 'openSurface' | 'setHeight' | 'setStatusControls'>;

/**
 * Host capabilities used by Work Status.
 */
export type StatusProps = {
  /**
   * Frame-local SDK bridge.
   */
  readonly host: LocaleHost & ServiceHost & StatusHost;
  /**
   * Per-device accordion preferences when supported by the host.
   */
  readonly storage?: SectionStorage | undefined;
};

import type { Message, Translator } from 'openchamber/i18n/i18n.types.ts';
import type { HostClient } from '@openchamber/sdk';

/**
 * External text stays verbatim. The frame resolves its own messages at render time so errors
 * and action results already on screen follow a language change.
 */
export type FrameMessage = Message;

/**
 * A frame's own host, never shared across machines or installations.
 */
export type LocaleHost = Pick<HostClient, 'onLocale'>;

/**
 * Reactive copy for the current frame.
 */
export type FrameLocale = {
  /**
   * Current language tag for local formatting.
   */
  readonly language: string;
  /**
   * Looks up a label under the current locale. Can be called repeatedly in JSX.
   *
   * @param key Dotted message path.
   * @param values Optional interpolation values.
   *
   * @example
   * ```ts
   * const label = t('common.refresh');
   * ```
   *
   * @returns Localized copy or the English fallback.
   */
  readonly t: Translator;
};

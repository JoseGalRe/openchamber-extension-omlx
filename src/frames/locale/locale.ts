import { createContext, createSignal, onCleanup, onSettled } from 'solid-js';

import { translate } from 'openchamber/i18n/i18n.ts';

import type { FrameLocale, LocaleHost } from './locale.types.ts';
import type { Translator } from 'openchamber/i18n/i18n.types.ts';
import type { Context } from 'solid-js';

const english: Translator = translate.bind(null, 'en');

/**
 * Standalone controls use English until mounted under a host.
 */
export const Locale: Context<FrameLocale> = createContext<FrameLocale>({
  language: 'en',
  t: english,
});

/**
 * Follows the frame's host language without remounting forms or discarding drafts.
 *
 * @param host The current frame's SDK bridge.
 *
 * @returns The translator scoped to this host.
 */
export function createLocale(host: LocaleHost): FrameLocale {
  const [locale, setLocale] = createSignal<null | string>(null);

  const t: Translator = (key, values) => translate(locale(), key, values);

  let stop: (() => void) | undefined;

  // A ready bridge can deliver the initial language synchronously.
  onSettled(() => {
    stop = host.onLocale?.((language) => {
      setLocale(language);
      document.documentElement.lang = language;
    });
  });

  onCleanup(() => stop?.());

  return {
    get language() {
      return locale() ?? 'en';
    },
    t,
  };
}

import { createRoot } from 'solid-js';
import { describe, expect, it, vi } from 'vite-plus/test';

import { flush } from '../testing/testing.ts';

import { createLocale } from './locale.ts';

import type { LocaleHost } from './locale.types.ts';

describe('frame locale', () => {
  it('uses English when the host has no locale subscription', () => {
    const { dispose, locale } = createRoot((cleanup) => ({ dispose: cleanup, locale: createLocale({}) }));

    expect(locale.t('common.refresh')).toBe('Refresh');

    dispose();
  });

  it('follows the host language and unsubscribes on disposal', async () => {
    const previous = document.documentElement.lang;
    const stop = vi.fn<() => void>();
    const onLocale = vi.fn<NonNullable<LocaleHost['onLocale']>>(() => stop);

    const { dispose, locale } = createRoot((cleanup) => ({
      dispose: cleanup,
      locale: createLocale({ onLocale }),
    }));

    try {
      expect(locale.language).toBe('en');
      expect(locale.t('common.cancel')).toBe('Cancel');

      await flush();

      onLocale.mock.calls[0]?.[0]('es');

      await flush();

      expect(document.documentElement.lang).toBe('es');

      expect(locale.language).toBe('es');
      expect(locale.t('common.cancel')).toBe('Cancelar');
    } finally {
      dispose();

      document.documentElement.lang = previous;
    }

    expect(stop).toHaveBeenCalledTimes(1);
  });
});

import { describe, expect, it } from 'vite-plus/test';

import { localizedTextSchema, messageText, t, translate } from './i18n.ts';
import english from './locales/en.json' with { type: 'json' };

import type { Catalog } from './i18n.types.ts';

const CATALOGS = import.meta.glob<typeof english>('./locales/*.json', { eager: true, import: 'default' });

function placeholders(section: Catalog): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(section)) {
    expect(key.split('-').every((part) => /^[a-z][a-z0-9]*$/u.test(part))).toBe(true);
    expect(typeof value !== 'string' || value.trim().length > 0).toBe(true);

    if (typeof value === 'string') {
      result[key] = (value.match(/\{\{[\w-]+\}\}/gu) ?? []).toSorted((a, b) => a.localeCompare(b));
    } else {
      result[key] = placeholders(value);
    }
  }

  return result;
}

describe('translation catalogs', () => {
  it('accepts deferred messages only for known translation keys', () => {
    const version = t('common.version', { version: '1.0' });

    expect(localizedTextSchema.parse(version)).toEqual(version);
    expect(localizedTextSchema.safeParse({ translationKey: 'unknown' }).success).toBe(false);
    expect(localizedTextSchema.safeParse({ translationKey: 42 }).success).toBe(false);
  });

  it.each(Object.entries(CATALOGS))('checks the locale tag, nested keys and placeholders in %s', (path, catalog) => {
    const tag = path.slice('./locales/'.length, -'.json'.length);

    expect(Intl.getCanonicalLocales(tag)).toEqual([tag]);
    expect(placeholders(catalog)).toEqual(placeholders(english));
    expect(translate(tag, 'common.refresh')).toBe(catalog.common.refresh);
  });

  it('uses the host language and falls back to English before connection or for unsupported locales', () => {
    expect(translate('ES-x-test', 'common.refresh')).toBe('Actualizar');
    expect(translate(null, 'common.refresh')).toBe('Refresh');
    expect(translate('und-x-test', 'common.refresh')).toBe('Refresh');
  });

  it('inserts supplied names literally, even when they resemble replacement tokens', () => {
    expect(translate('en', 'common.version', { version: '$& {{version}}' })).toBe('Version $& {{version}}');
    expect(translate('es', 'common.version', { version: '1.0' })).toBe('Versión 1.0');
    expect(translate('en', 'common.version', {})).toBe('Version {{version}}');
  });

  it('rejects section paths at compile time and shows the path if called from untyped code', () => {
    // @ts-expect-error A section is not a translatable leaf.
    const section = t('common');

    expect(messageText(section, translate.bind(null, 'en'))).toBe('common');
  });

  it('resolves deferred messages in the target language and preserves literal text', () => {
    const lookup = translate.bind(null, 'en');

    expect(messageText(t('common.version', { version: '1.0' }), lookup)).toBe('Version 1.0');
    expect(messageText('common.cancel', lookup)).toBe('common.cancel');
  });
});

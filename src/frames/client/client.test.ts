import { expect, it } from 'vite-plus/test';

import { isHttpsUrl } from './client.ts';

it('rejects unsafe or invalid external links', () => {
  expect(isHttpsUrl('https://example.org')).toBe(true);
  expect(isHttpsUrl('ftp://example.org')).toBe(false);
  expect(isHttpsUrl('https://user@example.org')).toBe(false);
  expect(isHttpsUrl('https://:pass@example.org')).toBe(false);
  expect(isHttpsUrl('https://example.org/\u{200B}')).toBe(false);
  expect(isHttpsUrl('/local')).toBe(false);
});

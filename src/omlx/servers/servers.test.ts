import { expect, it } from 'vite-plus/test';

import { normalizeOrigin, serverInfo, serverInput } from './servers.ts';

it('canonicalizes the origin and rejects credentials, paths and queries', () => {
  expect(normalizeOrigin('HTTPS://DEMO.TEST:443/')).toBe('https://demo.test');
  expect(normalizeOrigin('http://[::1]:8765')).toBe('http://[::1]:8765');

  for (const suffix of ['/models', '/..', '?key=1', '#fragment', '@other.test']) {
    expect(normalizeOrigin(`https://demo.test${suffix}`)).toBeNull();
  }
});

it('accepts credentials only on input and distinguishes retention from removal', () => {
  const input = { allowHttp: false, name: 'Studio', origin: 'https://demo.test' };

  const info = { hasKey: true, id: 1, name: input.name, origin: input.origin, revision: 2 };

  expect(serverInput.parse(input)).not.toHaveProperty('apiKey');
  expect(serverInput.parse({ ...input, apiKey: null }).apiKey).toBeNull();
  expect(serverInput.safeParse({ ...input, apiKey: 'bad\nkey' }).success).toBe(false);
  expect(serverInfo.parse(info)).toEqual(info);
  expect(serverInfo.safeParse({ ...info, apiKey: 'test-key' }).success).toBe(false);
});

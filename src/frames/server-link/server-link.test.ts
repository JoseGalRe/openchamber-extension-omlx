import { expect, it } from 'vite-plus/test';

import { readServerLink, serverLink } from './server-link.ts';

it('passes only a saved ID and revision, ignoring unrelated or invalid items', () => {
  const server = { id: 4, name: 'Studio', origin: 'https://studio.test', revision: 3 };
  const link = serverLink(server);

  expect(link).toEqual({ identifier: 'server:4:3', kind: 'link' });
  expect(readServerLink(link)).toEqual({ id: 4, revision: 3 });
  expect(readServerLink(null)).toBeUndefined();
  expect(readServerLink({ identifier: server.origin, kind: 'link' })).toBeUndefined();
  expect(readServerLink({ identifier: 'server:0:1', kind: 'link' })).toBeUndefined();
});

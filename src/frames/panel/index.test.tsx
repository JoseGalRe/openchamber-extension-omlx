import { expect, it } from 'vite-plus/test';

it('rejects an incomplete panel document before connecting to the host', async () => {
  await expect(import('./index.tsx')).rejects.toThrow('[omlx]: The Panel page has no #root.');
});

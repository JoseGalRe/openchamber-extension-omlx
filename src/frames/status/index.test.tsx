import { expect, it } from 'vite-plus/test';

it('rejects an incomplete Work Status document before connecting to the host', async () => {
  await expect(import('./index.tsx')).rejects.toThrow('[omlx]: The Work Status page has no #root.');
});

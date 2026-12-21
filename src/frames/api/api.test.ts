import { expect, it, vi } from 'vite-plus/test';

import { createApi } from './api.ts';

import type { ServiceHost } from './api.types.ts';

it('rejects malformed reads and reports uncertain writes without replaying them', async () => {
  const serviceRequest = vi.fn<ServiceHost['serviceRequest']>().mockResolvedValue({ body: '{}', status: 200 });
  const api = createApi({ serviceRequest });

  const target = { id: 3, revision: 7 };

  const edit = { id: 'alpha', parameters: {}, revision: 0, visible: true };

  await expect(api.inspect(target)).resolves.toEqual({ error: 'invalid-data', value: null });
  await expect(api.configure(target, edit, 'probe')).resolves.toEqual({ error: 'unknown', value: null });

  expect(serviceRequest.mock.calls).toEqual([
    [{ method: 'GET', path: '/servers/3/7/snapshot' }],
    [{ body: JSON.stringify(edit), method: 'POST', path: '/servers/3/7/probe' }],
  ]);
});

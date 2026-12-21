import { expect, it, vi } from 'vite-plus/test';

import { flush, getByRole } from '../testing.ts';

import { setup } from './frame.tsx';

import type { GuestRequestResult } from '@openchamber/sdk';

it('delivers locale changes only while the frame is subscribed', async () => {
  const view = setup();

  await flush();

  expect(getByRole(view.root, 'tab', 'Models')).toBeDefined();
  view.state.locale('es');

  await flush();

  expect(document.documentElement.lang).toBe('es');

  view.dispose();

  view.state.locale('en');

  await flush();

  expect(document.documentElement.lang).toBe('es');
});

it('rejects unknown routes and missing write bodies without mutating the fixture', async () => {
  const { commands, host, saved, servers } = setup();

  await expect(host.serviceRequest({ method: 'GET', path: '/unexpected' })).rejects.toThrow('Unexpected route');

  for (const path of ['/servers/save', '/servers/remove', '/servers/1/1/commands']) {
    await expect(host.serviceRequest({ method: 'POST', path })).rejects.toThrow(SyntaxError);
  }

  expect(commands).toEqual([]);
  expect(saved).toEqual([]);
  expect(servers).toHaveLength(1);
});

it.each([true, false])('ignores the server list after a frame closes (status: %s)', async (status) => {
  const view = setup(false, status);

  await flush();

  const slow = Promise.withResolvers<GuestRequestResult>();
  const bridge = vi.spyOn(view.host, 'serviceRequest').mockReturnValueOnce(slow.promise);

  getByRole(view.root, 'button', 'Refresh').click();

  await flush();

  view.dispose();

  slow.resolve({ body: JSON.stringify(view.servers), status: 200 });

  await flush();

  expect(bridge).toHaveBeenCalledOnce();
});

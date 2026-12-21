import { expect, it, vi } from 'vite-plus/test';

import { setup } from '../testing/frame/frame.tsx';
import { flush, getByRole } from '../testing/testing.ts';

import type { SectionStorage } from '../sections/sections.types.ts';
import type { GuestRequestResult } from '@openchamber/sdk';

it('handles storage errors, missing snapshots, incorrect origins and unavailable activity', async () => {
  const view = setup(false, false, {
    get: vi.fn<SectionStorage['get']>().mockRejectedValue(new Error('disabled')),
    set: vi.fn<SectionStorage['set']>(),
  });

  await flush();

  expect(view.root.textContent).toContain('preferences');

  const original = view.host.serviceRequest.bind(view.host);
  const bridge = vi.spyOn(view.host, 'serviceRequest');

  for (const [path, body, message] of [
    ['snapshot', '{}', 'Last known state'],
    ['snapshot', JSON.stringify({ ...view.snapshot, origin: 'https://different.test' }), 'The server or model changed'],
    ['activity', '{"error":"forbidden"}', 'This key does not grant access'],
  ] as const) {
    bridge.mockImplementation((request) => request.path.endsWith(path)
      ? Promise.resolve({ body, status: path === 'activity' ? 403 : 200 })
      : original(request));

    getByRole(view.root, 'button', 'Refresh').click();

    await flush();

    expect(view.root.textContent).toContain(message);
  }
});

it.each([true, false])('does not resume reads after closing during a write (settings: %s)', async (settings) => {
  const view = setup(settings);

  await flush();

  if (settings) {
    view.fill('Name', 'Mac');
    view.fill('oMLX address', 'https://example.test');
  } else {
    getByRole(view.root, 'button', 'Load alpha').click();
  }

  await flush();

  const slow = Promise.withResolvers<GuestRequestResult>();
  const bridge = vi.spyOn(view.host, 'serviceRequest').mockReturnValueOnce(slow.promise);

  getByRole(view.root, 'button', settings ? 'Save' : 'Load').click();

  await flush();

  view.dispose();

  slow.resolve({ body: '{}', status: 500 });

  await flush();

  expect(bridge).toHaveBeenCalledOnce();
});

it('keeps the newly added server active when an older snapshot finishes late', async () => {
  const view = setup();
  const gate = Promise.withResolvers<void>();

  view.state.first = gate.promise;

  await flush();

  getByRole(view.root, 'tab', 'Settings').click();

  await flush();

  getByRole(view.root, 'button', 'Add server').click();

  await flush();

  view.fill('Name', 'Second');
  view.fill('oMLX address', 'https://second.test');

  await flush();

  getByRole(view.root, 'button', 'Save').click();

  await flush();

  expect(view.root.textContent).toContain('second.test');
  gate.resolve();

  await flush();

  expect(view.root.textContent).not.toContain('example.test');
  getByRole(view.root, 'tab', 'Server').click();

  await flush();

  expect(view.root.textContent).toContain('Second');
  expect(view.root.textContent).toContain('second.test');
});

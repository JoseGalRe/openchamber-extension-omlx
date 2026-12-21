import { expect, it, vi } from 'vite-plus/test';

import { setup } from 'frames/testing/frame/frame.tsx';
import { flush, getByLabelText, getByRole, queryAllByRole } from 'frames/testing/testing.ts';
import spanish from 'openchamber/i18n/locales/es.json' with { type: 'json' };

import type { GuestRequestResult } from '@openchamber/sdk';

const enter = () => new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Enter' });

it('protects an in-flight edit, validates Enter and recovers from rejected saves and removals', async () => {
  const view = setup(true);

  await flush();

  getByRole(view.root, 'tab', 'Models').click();

  await flush();

  getByRole(view.root, 'button', 'Add server').click();

  await flush();

  view.fill('oMLX address', 'https://example.test');

  const name = view.field('Name');

  await flush();

  name.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }));
  name.dispatchEvent(enter());

  await flush();

  expect(view.root.textContent).toContain('Check the name');
  view.fill('Name', 'Mac');

  await flush();

  const slow = Promise.withResolvers<GuestRequestResult>();
  const bridge = vi.spyOn(view.host, 'serviceRequest').mockReturnValueOnce(slow.promise);

  name.dispatchEvent(enter());
  name.dispatchEvent(enter());

  await flush();

  getByRole(view.root, 'tab', 'Server').click();
  slow.resolve({ body: '{"error":"duplicate"}', status: 409 });

  await flush();

  expect(view.root.textContent).toContain('A server with this address already exists');
  expect(bridge).toHaveBeenCalledTimes(1);
  name.dispatchEvent(enter());

  await flush();

  getByRole(view.root, 'tab', 'Settings').click();

  await flush();

  expect(view.root.textContent).toContain('No key');
  getByRole(view.root, 'button', 'Edit Mac').click();

  await flush();

  getByRole(view.root, 'button', 'Cancel').click();

  await flush();

  for (const action of ['Cancel', 'Remove']) {
    getByRole(view.root, 'button', 'Remove Mac').click();

    await flush();

    bridge.mockResolvedValueOnce({ body: '{}', status: 200 });
    getByRole(view.root, 'button', action).click();

    await flush();
  }

  expect(view.root.textContent).toContain('Outcome unknown');
  expect(view.servers).toHaveLength(1);
});

it('hides connection actions until the initial list recovers', async () => {
  const view = setup(true);

  await flush();

  view.state.fail = true;
  getByRole(view.root, 'button', 'Refresh').click();

  await flush();

  expect(queryAllByRole(view.root, 'button', 'Save')).toHaveLength(0);
  expect(queryAllByRole(view.root, 'button', 'Add server')).toHaveLength(0);
  view.state.fail = false;
  getByRole(view.root, 'button', 'Refresh').click();

  await flush();

  expect(getByRole(view.root, 'button', 'Save')).toBeDefined();
});

it('starts on settings, requires HTTP consent and confirms deletion of the last server', async () => {
  const view = setup(true);

  await flush();

  expect(getByRole(view.root, 'tab', 'Settings').getAttribute('aria-selected')).toBe('true');
  view.fill('Name', 'Studio');
  view.fill('oMLX address', 'http://studio.test:8765/');
  view.fill('API key', 'demo-key');

  await flush();

  getByRole(view.root, 'button', 'Save').click();

  await flush();

  expect(view.saved).toHaveLength(0);
  expect(view.root.textContent).toContain('Allow HTTP explicitly');
  view.field('Allow unencrypted HTTP').click();

  await flush();

  getByRole(view.root, 'button', 'Save').click();

  await flush();

  expect(view.saved).toEqual([{ allowHttp: true, apiKey: 'demo-key', name: 'Studio', origin: 'http://studio.test:8765' }]);
  expect(view.root.textContent).toContain('studio.test:8765');
  getByRole(view.root, 'tab', 'Settings').click();

  await flush();

  getByRole(view.root, 'button', 'Remove Studio').click();

  await flush();

  expect(view.servers).toHaveLength(1);
  getByRole(view.root, 'button', 'Remove').click();

  await flush();

  expect(view.servers).toHaveLength(0);
  expect(view.field('Name').value).toBe('');
});

it('leaves saved keys out of the form and requires a new key or explicit removal on origin change', async () => {
  const view = setup();

  await flush();

  getByRole(view.root, 'tab', 'Settings').click();

  await flush();

  getByRole(view.root, 'button', 'Edit Mac').click();

  await flush();

  expect(view.field('API key').value).toBe('');
  view.fill('oMLX address', 'https://desk.test');

  await flush();

  getByRole(view.root, 'button', 'Save').click();

  await flush();

  expect(view.saved).toHaveLength(0);
  view.field('Remove saved key').click();

  await flush();

  getByRole(view.root, 'button', 'Save').click();

  await flush();

  expect(view.saved).toEqual([{
    allowHttp: false,
    apiKey: null,
    name: 'Mac',
    origin: 'https://desk.test',
    target: { id: 1, revision: 1 },
  }]);
});

it('switches servers from settings cards and translates the active connection without remounting', async () => {
  const view = setup();

  await flush();

  expect(queryAllByRole(view.root, 'button', 'Active server')).toHaveLength(0);
  expect(view.root.textContent).toContain('Mac');
  view.servers.push({ hasKey: true, id: 2, name: 'Lab', origin: 'https://second.test', revision: 1 });
  getByRole(view.root, 'button', 'Refresh').click();

  await flush();

  getByRole(view.root, 'tab', 'Settings').click();

  await flush();

  const group = getByRole(view.root, 'radiogroup', 'Active server');
  const first = getByLabelText(group, 'Mac · https://example.test', 'radio');
  const second = getByLabelText(group, 'Lab · https://second.test', 'radio');

  expect(first.checked).toBe(true);
  expect(second.checked).toBe(false);
  getByRole(group, 'button', 'Remove Mac').click();

  await flush();

  second.click();

  await flush();

  expect(first.checked).toBe(false);
  expect(second.checked).toBe(true);
  expect(queryAllByRole(group, 'button', 'Remove')).toHaveLength(0);
  expect(view.saved).toEqual([]);
  getByRole(view.root, 'tab', 'Server').click();

  await flush();

  expect(view.root.textContent).toContain('Lab');
  expect(view.root.textContent).toContain('second.test');
  expect(view.root.textContent).not.toContain('example.test');
  expect(view.root.textContent).toContain('Connection');
  view.state.locale('es-ES');

  await flush();

  expect(view.root.textContent).toContain(spanish.server.connection);
  expect(view.root.textContent).toContain('Lab');
});

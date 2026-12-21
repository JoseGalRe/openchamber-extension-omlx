import { assert, expect, it, onTestFinished, vi } from 'vite-plus/test';

import { setup } from '../testing/frame/frame.tsx';
import { flush, getByRole, queryAllByRole } from '../testing/testing.ts';

import type { SectionStorage } from '../sections/sections.types.ts';
import type { GuestRequestResult } from '@openchamber/sdk';

it('shows each server independently, rejects late activity and shows memory with no known limit', async () => {
  const view = setup(false, true);
  const second = { hasKey: true, id: 2, name: 'Other', origin: 'https://other.test', revision: 1 };
  const original = view.host.serviceRequest.bind(view.host);
  const slow = Promise.withResolvers<GuestRequestResult>();

  view.servers.push(second);

  vi.spyOn(view.host, 'serviceRequest').mockImplementation((request) => request.path === '/servers/1/1/activity'
    ? slow.promise
    : original(request));

  await flush();

  view.activity.memory = 0;
  view.activity.loading = 1;
  getByRole(view.root, 'button', 'Refresh').click();

  await flush();

  const other = getByRole(view.root, 'group', 'Other · https://other.test');

  expect(view.root.textContent).not.toContain('Servers ·');
  expect(other.textContent).toContain('Other');
  expect(other.textContent).not.toContain('https://other.test');

  expect(getByRole(other, 'strong', 'Other').title).toBe('https://other.test');
  expect(getByRole(view.root, 'button', 'Refresh')).toBeDefined();
  expect(queryAllByRole(view.root, 'button', 'Open oMLX panel')).toHaveLength(0);
  expect(queryAllByRole(view.root, 'button', 'Active server')).toHaveLength(0);
  expect(getByRole(view.root, 'group', 'Mac · https://example.test').textContent).toContain('No data');

  expect(other.textContent).toContain('Loading…');
  expect(other.textContent).toContain('0.0 GiB');

  view.servers.shift();

  getByRole(view.root, 'button', 'Refresh').click();

  await flush();

  slow.resolve({ body: '{"error":"forbidden"}', status: 403 });

  await flush();

  expect(view.root.textContent).not.toContain('Mac');
  expect(queryAllByRole(view.root, 'alert')).toHaveLength(0);

  view.activity.limit = 2 ** 30;

  view.activity.models = [{
    active: 0,
    elapsed: null,
    generated: null,
    generating: 0,
    id: 'other-model',
    prefilling: 0,
    prompt: null,
    speed: null,
    waiting: 1,
  }];

  getByRole(view.root, 'button', 'Refresh').click();

  await flush();

  expect(view.root.textContent).toContain('other-model');
});

it('limits concurrent reads, isolates failures and skips queued servers after closing Work Status', async () => {
  const view = setup(true, true);
  const slow = Promise.withResolvers<GuestRequestResult>();
  const original = view.host.serviceRequest.bind(view.host);
  const reads: string[] = [];

  await flush();

  for (let id = 1; id <= 6; id++) {
    view.servers.push({ hasKey: true, id, name: `Host ${id}`, origin: `https://${id}.test`, revision: 1 });
  }

  vi.spyOn(view.host, 'serviceRequest').mockImplementation((request) => {
    if (request.path === '/servers') {
      return original(request);
    }

    reads.push(request.path);

    return request.path === '/servers/2/1/activity'
      ? Promise.resolve({ body: '{"error":"forbidden"}', status: 403 })
      : slow.promise;
  });

  const refresh = getByRole(view.root, 'button', 'Refresh');

  refresh.click();
  refresh.click();

  await flush();

  expect(reads).toEqual([1, 2, 3, 4, 5].map((id) => `/servers/${id}/1/activity`));
  expect(getByRole(view.root, 'group', 'Host 2 · https://2.test').textContent).toContain('This key does not grant access');
  expect(queryAllByRole(view.root, 'alert')).toHaveLength(1);

  view.dispose();

  slow.resolve({ body: JSON.stringify(view.activity), status: 200 });

  await flush();

  expect(reads).toHaveLength(5);
});

it('publishes only refresh in the native title and opens the chosen card through its own link', async () => {
  const view = setup(false, true);

  await flush();

  const directory = view.host.onDirectory.mock.calls[0]?.[0];
  const activate = view.host.onStatusControl.mock.calls[0]?.[0];

  assert.isDefined(directory);
  assert.isDefined(activate);

  expect(view.host.setStatusControls).not.toHaveBeenCalled();
  directory(null);

  await flush();

  expect(view.host.setStatusControls).toHaveBeenCalledWith([
    { disabled: false, id: 'refresh', kind: 'button', label: '↻' },
  ]);

  expect(queryAllByRole(view.root, 'button', 'Refresh')).toHaveLength(0);
  activate({ id: 'open-panel' });

  expect(view.host.openSurface).not.toHaveBeenCalled();
  view.servers.push({ hasKey: false, id: 2, name: 'Studio', origin: 'https://studio.test', revision: 3 });

  activate({ id: 'refresh' });

  await flush();

  expect(view.root.textContent).toContain('Studio');
  expect(queryAllByRole(view.root, 'button', 'Refresh')).toHaveLength(0);
  getByRole(view.root, 'button', 'Studio').click();

  await flush();

  expect(view.root.textContent).toContain('No key');
  expect(view.host.openSurface).not.toHaveBeenCalled();
  getByRole(view.root, 'button', 'Open Studio in Models · https://studio.test').click();
  expect(view.host.openSurface).toHaveBeenCalledWith('plugin:omlx', { item: { identifier: 'server:2:3', kind: 'link' } });

  view.dispose();

  expect(view.host.onDirectory.mock.results[0]?.value).toHaveBeenCalledOnce();
  expect(view.host.onStatusControl.mock.results[0]?.value).toHaveBeenCalledOnce();
});

it('keeps frame actions on rejected publication and ignores late header acknowledgements', async () => {
  const view = setup(false, true);
  const slow = Promise.withResolvers<void>();

  await flush();

  const directory = view.host.onDirectory.mock.calls[0]?.[0];

  assert.isDefined(directory);
  view.host.setStatusControls.mockReturnValueOnce(slow.promise).mockRejectedValueOnce(new Error('unsupported'));
  directory('/first');

  await flush();

  directory('/second');

  await flush();

  slow.resolve();

  await flush();

  expect(view.host.setStatusControls).toHaveBeenCalledTimes(2);
  expect(getByRole(view.root, 'button', 'Refresh')).toBeDefined();
  expect(queryAllByRole(view.root, 'button', 'Open oMLX panel')).toHaveLength(0);
});

it('remembers separate accordion choices across refresh, revision changes and reopening', async () => {
  const saved = new Map<string, boolean>();

  const storage = {
    get: vi.fn<SectionStorage['get']>().mockImplementation((key) => Promise.resolve(saved.get(key) ?? null)),
    set: vi.fn<SectionStorage['set']>().mockImplementation((key, value) => {
      saved.set(key, Boolean(value));

      return Promise.resolve();
    }),
  };

  const view = setup(false, true, storage);

  await flush();

  const title = getByRole(view.root, 'button', 'Mac');

  expect(title.getAttribute('aria-expanded')).toBe('true');
  title.click();

  await flush();

  expect(storage.set).toHaveBeenCalledWith('sections.v1.status.1', true, { scope: 'device' });
  expect(title.getAttribute('aria-expanded')).toBe('false');
  expect(view.root.textContent).not.toContain('Average generation');
  expect(view.root.textContent).toContain('Idle');
  expect(view.root.textContent).toContain('0 tok/s');
  view.servers.push({ hasKey: true, id: 2, name: 'Lab', origin: 'https://lab.test', revision: 1 });

  const [server] = view.servers;

  assert.isDefined(server);
  server.revision++;
  getByRole(view.root, 'button', 'Refresh').click();

  await flush();

  expect(getByRole(view.root, 'button', 'Mac').getAttribute('aria-expanded')).toBe('false');
  expect(getByRole(view.root, 'button', 'Lab').getAttribute('aria-expanded')).toBe('true');

  view.dispose();

  const reopened = setup(false, true, storage);

  await flush();

  const restored = getByRole(reopened.root, 'button', 'Mac');

  expect(restored.getAttribute('aria-expanded')).toBe('false');
  restored.click();

  await flush();

  expect(restored.getAttribute('aria-expanded')).toBe('true');
  expect(storage.set).toHaveBeenLastCalledWith('sections.v1.status.1', false, { scope: 'device' });
  expect(reopened.root.textContent).toContain('Average generation');
});

it('distinguishes pending and failed collapsed reads when device storage fails', async () => {
  const storage = {
    get: vi.fn<SectionStorage['get']>().mockRejectedValue(new Error('unavailable')),
    set: vi.fn<SectionStorage['set']>().mockResolvedValue(undefined),
  };

  const view = setup(false, true, storage);

  await flush();

  expect(view.root.textContent).toContain('preferences');

  const pending = Promise.withResolvers<GuestRequestResult>();
  const original = view.host.serviceRequest.bind(view.host);

  vi.spyOn(view.host, 'serviceRequest').mockImplementation((request) => {
    return request.path.endsWith('/activity') ? pending.promise : original(request);
  });

  getByRole(view.root, 'button', 'Mac').click();
  getByRole(view.root, 'button', 'Refresh').click();

  await flush();

  expect(view.root.textContent).toContain('Reading');
  pending.resolve({ body: '{"error":"unreachable"}', status: 502 });

  await flush();

  expect(view.root.textContent).toContain('No data');
  expect(view.root.textContent).not.toContain('0 tok/s');
});

it('opens the panel from an empty status and reports missing credentials and bridge failures', async () => {
  const view = setup(true, true);

  await flush();

  expect(view.root.textContent).toContain('Add a server');
  view.host.openSurface.mockRejectedValueOnce(new Error('denied'));

  const open = getByRole(view.root, 'button', 'Open oMLX panel');

  open.click();

  await flush();

  expect(view.root.textContent).toContain('could not open');
  open.click();
  view.servers.push({ hasKey: false, id: 1, name: 'Public', origin: 'https://example.test', revision: 1 });
  getByRole(view.root, 'button', 'Refresh').click();

  await flush();

  expect(view.host.openSurface).toHaveBeenCalledWith('plugin:omlx');
  expect(view.root.textContent).toContain('Add an API key');

  view.state.fail = true;
  getByRole(view.root, 'button', 'Refresh').click();

  await flush();

  expect(view.root.textContent).toContain('Cannot reach the extension service');
});

it('retries rejected frame height changes and deduplicates settled sizes', async () => {
  const observed: ResizeObserverCallback[] = [];
  const observer = { disconnect: vi.fn<() => void>(), observe: vi.fn<() => void>(), unobserve: vi.fn<() => void>() };

  vi.stubGlobal('ResizeObserver', new Proxy(ResizeObserver, {
    construct(_target, args: [ResizeObserverCallback]) {
      const [callback] = args;

      observed.push(callback);

      return observer;
    },
  }));

  const view = setup(true, true);
  const [resize] = observed;

  assert.isDefined(resize);
  vi.spyOn(document.body, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 300, 134.5));
  view.host.setHeight.mockRejectedValueOnce(new Error('resizing disabled'));
  resize([], observer);

  await flush();

  resize([], observer);
  resize([], observer);
  expect(view.host.setHeight).toHaveBeenCalledTimes(2);
  expect(view.host.setHeight).toHaveBeenCalledWith(135);
});

it('retains averages for a restricted key without using them as the current rate', async () => {
  const view = setup(false, true);

  view.activity.active = 1;
  view.activity.detailError = 'forbidden';
  view.activity.memory = 16 * 2 ** 30;
  view.activity.limit = 32 * 2 ** 30;

  await flush();

  expect(view.root.textContent).toContain('45.8 tok/s');
  expect(view.root.textContent).toContain('No data');
  expect(view.root.textContent).toContain('16.0 GiB');
  expect(view.root.textContent).toContain('admin access');
  expect(view.root.textContent).not.toContain('Settings');
  expect(view.state.polls).toBe(1);
  getByRole(view.root, 'button', 'Mac').click();

  await flush();

  expect(view.root.textContent).toContain('In use');
  expect(view.root.textContent).toContain('—');
  expect(view.root.textContent).not.toContain('tok/s');
});

it('updates the Work Status speed each second and clears live values on idle', async () => {
  vi.useFakeTimers();

  onTestFinished(() => {
    vi.useRealTimers();
  });

  const view = setup(false, true);

  view.activity.active = 1;
  view.activity.loaded = ['alpha'];

  view.activity.models = [{
    active: 1,
    elapsed: 12,
    generated: 584,
    generating: 1,
    id: 'alpha',
    prefilling: 0,
    prompt: 2048,
    speed: 48.6,
    waiting: 0,
  }];

  await vi.advanceTimersByTimeAsync(20);
  expect(view.root.textContent).toContain('48.6 tok/s');

  getByRole(view.root, 'button', 'Mac').click();

  view.activity.models = view.activity.models.map((item) => ({ ...item, speed: 42.1 }));

  await vi.advanceTimersByTimeAsync(1000);

  expect(view.root.textContent).toContain('42.1 tok/s');
  expect(view.root.textContent).toContain('Generating');
  expect(view.root.textContent).not.toContain('Average generation');
  expect(view.host.openSurface).not.toHaveBeenCalled();

  view.activity.active = 0;
  view.activity.models = [];

  await vi.advanceTimersByTimeAsync(1000);

  expect(view.root.textContent).toContain('Idle');
  expect(view.root.textContent).not.toContain('42.1 tok/s');
  expect(view.root.textContent).toContain('0 tok/s');
  getByRole(view.root, 'button', 'Mac').click();

  await vi.advanceTimersByTimeAsync(1);

  expect(view.root.textContent).toContain('Peak 48.6 tok/s');
  expect(view.root.textContent).toContain('Average generation');

  await vi.advanceTimersByTimeAsync(4000);

  expect(view.state.polls).toBe(3);

  await vi.advanceTimersByTimeAsync(60_000);

  expect(view.root.textContent).toContain('Peak 0 tok/s');
  expect(view.root.textContent).toContain('Idle');
});

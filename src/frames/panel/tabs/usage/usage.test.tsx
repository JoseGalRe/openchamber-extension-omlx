import { assert, expect, it, vi } from 'vite-plus/test';

import { setup } from 'frames/testing/frame/frame.tsx';
import { flush, getByRole, queryAllByRole } from 'frames/testing/testing.ts';
import spanish from 'openchamber/i18n/locales/es.json' with { type: 'json' };

import type { FrameView } from 'frames/testing/frame/frame.types.ts';
import type { Usage } from 'omlx/usage/usage.types.ts';
import type { GuestRequestResult } from '@openchamber/sdk';

const report: Usage = {
  available: true,
  buckets: Array.from({ length: 24 }, (_, index) => ({
    label: `${String(index).padStart(2, '0')}:00`,
    output: index === 12 ? 1200 : 0,
    requests: index === 12 ? 3 : 0,
  })),
  cache: 75,
  dropped: 0,
  enabled: true,
  generation: 24,
  input: 900,
  models: [{ id: 'previous-model', output: 1200, requests: 3 }],
  output: 1200,
  prefill: 862,
  requests: 3,
  start: '2026-12-21',
  utc: false,
};

function reply(data: unknown, status = 200) {
  return { body: JSON.stringify(data), status };
}

function server(view: FrameView, name: string) {
  const button = queryAllByRole(view.root, 'button').find((item) => item.textContent.startsWith(name));

  assert.isDefined(button);

  return button;
}

it('keeps live counters, concurrent generations and history separate across servers and locales', async () => {
  const view = setup();

  view.servers.push(
    { hasKey: true, id: 2, name: 'Lab', origin: 'https://lab.test', revision: 2 },
    { hasKey: true, id: 3, name: 'Atlas', origin: 'https://atlas.test', revision: 1 },
    { hasKey: false, id: 4, name: 'Public', origin: 'https://public.test', revision: 1 },
  );

  const original = view.host.serviceRequest.bind(view.host);
  const bridge = vi.spyOn(view.host, 'serviceRequest');

  const model = {
    active: 2,
    elapsed: null,
    generated: 24,
    generating: 2,
    id: 'demo',
    prefilling: 0,
    prompt: 200,
    requests: [{ elapsed: 4, generated: 24, speed: 6 }, { elapsed: null, generated: null, speed: null }],
    speed: null,
    waiting: 1,
  };

  bridge.mockImplementation((request) => {
    if (request.path.startsWith('/servers/3/')) {
      return Promise.resolve(reply({ error: 'unreachable' }, 502));
    }

    if (request.path.startsWith('/servers/2/')) {
      return request.path.endsWith('/activity')
        ? Promise.resolve(reply({ ...view.activity, detailError: 'forbidden', waiting: 5 }))
        : Promise.resolve(reply({ error: 'unauthorized' }, 502));
    }

    if (request.path.includes('/usage/')) {
      return Promise.resolve(reply(report));
    }

    return original(request);
  });

  Object.assign(view.activity, {
    active: 2,
    limit: 10 * 2 ** 30,
    loaded: ['demo'],
    memory: 9 * 2 ** 30,
    models: [model, { ...model, active: 0, generating: 0, id: 'queued-model', requests: [] }],
    waiting: 1,
  });

  await flush();

  getByRole(view.root, 'button', 'Refresh').click();

  await flush();

  getByRole(view.root, 'tab', 'Usage').click();

  await flush();

  expect(view.root.textContent).toContain('Online: 2 / 4');
  expect(view.root.textContent).toContain('High model memory usage: 90 %');
  expect(server(view, 'Lab').textContent).toContain('Queued: 5');
  expect(server(view, 'Atlas').textContent).toContain('Cannot reach');
  expect(view.root.textContent).toContain('1,200');
  expect(view.root.textContent).toContain('75 %');
  expect(view.root.textContent).toContain('previous-model');
  expect(view.root.textContent).toContain('6 tok/s');
  expect(view.root.textContent).toContain('queued-model');
  expect(view.root.textContent).toContain('— s');
  expect(getByRole(view.root, 'progressbar', 'previous-model').getAttribute('aria-valuenow')).toBe('100');
  view.state.locale('es');

  await flush();

  expect(view.root.textContent).toContain(spanish.usage.history.replace('{{name}}', 'Mac'));
  expect(view.root.textContent).toContain(spanish.usage.queued.replace('{{count}}', '5'));
  expect(server(view, 'Atlas').textContent).toContain(spanish.error.unreachable);
  view.state.locale('en');
  server(view, 'Lab').click();

  await flush();

  expect(view.root.textContent).toContain('History requires an administrator key');
  expect(view.root.textContent).not.toContain('previous-model');
  expect(server(view, 'Lab').getAttribute('aria-pressed')).toBe('true');
  server(view, 'Atlas').click();

  await flush();

  expect(view.root.textContent).toContain('Atlas · History');
  server(view, 'Public').click();

  await flush();

  expect(view.root.textContent).toContain('Add an API key');
  expect(bridge.mock.calls.some(([request]) => request.path.startsWith('/servers/4/'))).toBe(false);
  getByRole(view.root, 'tab', 'Server').click();

  await flush();

  expect(view.root.textContent).toContain('Mac');
  expect(view.root.textContent).not.toContain('Atlas');
});

it('returns to a remaining server after a refresh and clears usage if the server list fails', async () => {
  const view = setup();

  view.servers.push({ hasKey: true, id: 2, name: 'Lab', origin: 'https://lab.test', revision: 1 });
  view.activity.limit = 16 * 2 ** 30;
  view.activity.memory = 4 * 2 ** 30;

  await flush();

  getByRole(view.root, 'button', 'Refresh').click();

  await flush();

  getByRole(view.root, 'tab', 'Usage').click();

  await flush();

  expect(view.root.textContent).toContain('4.0 GiB / 16.0 GiB');
  server(view, 'Lab').click();

  await flush();

  expect(view.root.textContent).toContain('Lab · History');
  view.servers.pop();
  getByRole(view.root, 'button', 'Refresh').click();

  await flush();

  expect(view.root.textContent).toContain('Mac · History');
  expect(view.root.textContent).not.toContain('Lab');
  view.state.fail = true;
  getByRole(view.root, 'button', 'Refresh').click();

  await flush();

  expect(view.root.textContent).not.toContain('Mac · History');
  expect(getByRole(view.root, 'alert').textContent).toContain('OpenChamber');
});

it('discards late periods and labels disabled, unavailable, empty and incomplete history', async () => {
  const view = setup();
  const original = view.host.serviceRequest.bind(view.host);
  const pending = Promise.withResolvers<GuestRequestResult>();

  const buckets = Array.from({ length: 7 }, (_, index) => ({ label: `2026-12-${15 + index}`, output: 0, requests: 1 }));

  const week = { ...report, buckets, cache: null, dropped: 2, models: [{ id: 'demo', output: 0, requests: 7 }], output: 0 };

  const responses = [
    pending.promise,
    reply(week),
    reply({ ...report, enabled: false }),
    reply({ ...report, available: false }),
    reply({ ...report, requests: 0 }),
    reply({ ...report, utc: true }),
    reply({ error: 'forbidden' }, 502),
  ];

  const history: string[] = [];

  vi.spyOn(view.host, 'serviceRequest').mockImplementation((request) => {
    if (!request.path.includes('/usage/')) {
      return original(request);
    }

    history.push(request.path);

    return Promise.resolve(responses.shift() ?? reply({}));
  });

  await flush();

  getByRole(view.root, 'tab', 'Usage').click();

  await flush();

  getByRole(view.root, 'button', '7 days').click();

  await flush();

  pending.resolve(reply(report));

  await flush();

  expect(history).toEqual(['/servers/1/1/usage/today', '/servers/1/1/usage/7d']);
  expect(view.root.textContent).toContain('Daily · Server time');
  expect(view.root.textContent).toContain('Incomplete history');
  expect(view.root.textContent).not.toContain('previous-model');
  expect(view.root.textContent).not.toContain('NaN');

  for (const [label, expected] of [
    ['Yesterday', 'recording is off'],
    ['Today', 'History is unavailable'],
    ['Yesterday', 'No requests recorded'],
    ['Today', 'Hourly · UTC'],
    ['Yesterday', 'administrator key'],
    ['Today', 'Unexpected oMLX response'],
  ] as const) {
    getByRole(view.root, 'button', label).click();

    await flush();

    expect(view.root.textContent).toContain(expected);
  }
});

it('suspends hidden reads and refreshes live history only while the tab is open', async () => {
  vi.useFakeTimers();

  const view = setup();
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  const original = view.host.serviceRequest.bind(view.host);
  const read = vi.fn<() => Promise<GuestRequestResult>>().mockResolvedValue(reply(report));

  vi.spyOn(view.host, 'serviceRequest').mockImplementation((request) => {
    return request.path.includes('/usage/') ? read() : original(request);
  });

  await vi.advanceTimersByTimeAsync(20);

  getByRole(view.root, 'tab', 'Usage').click();

  await vi.advanceTimersByTimeAsync(20);

  expect(read).not.toHaveBeenCalled();
  hidden.mockReturnValue(false);
  document.dispatchEvent(new Event('visibilitychange'));

  await vi.advanceTimersByTimeAsync(60_010);

  expect(read).toHaveBeenCalledTimes(2);
  getByRole(view.root, 'button', 'Yesterday').click();

  await vi.advanceTimersByTimeAsync(60_010);

  expect(read).toHaveBeenCalledTimes(3);
  getByRole(view.root, 'tab', 'Models').click();

  await vi.advanceTimersByTimeAsync(20);

  document.dispatchEvent(new Event('visibilitychange'));
  expect(read).toHaveBeenCalledTimes(3);
});

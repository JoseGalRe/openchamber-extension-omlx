import { assert, expect, it, onTestFinished, vi } from 'vite-plus/test';

import { setup } from 'frames/testing/frame/frame.tsx';
import { flush, getByRole, queryAllByRole } from 'frames/testing/testing.ts';
import { translate } from 'openchamber/i18n/i18n.ts';

it('shows server totals, phases, unavailable counters and memory pressure without conflating null and zero', async () => {
  vi.useFakeTimers();

  const view = setup();
  const first = view.snapshot.models[0];

  assert.isDefined(first);
  view.snapshot.memory = view.snapshot.limit * 0.75;

  view.snapshot.models = [
    { ...first, id: 'pinned', pinned: true },
    { ...first, actionable: false, id: 'hidden' },
    { ...first, id: 'loading', loading: true },
    { ...first, context: 8192, id: 'disk' },
    { ...first, id: 'busy', loaded: true },
    { ...first, id: 'queued', loaded: true },
    { ...first, id: 'prefill', loaded: true },
    { ...first, id: 'generation', loaded: true },
  ];

  view.snapshot.total = view.snapshot.models.length;

  const sample = {
    active: 0,
    elapsed: null,
    generated: null,
    generating: 0,
    id: 'generation',
    prefilling: 0,
    prompt: null,
    speed: null,
    waiting: 0,
  };

  view.activity.models = [
    { ...sample, active: 1, id: 'busy' },
    { ...sample, id: 'queued', waiting: 1 },
    { ...sample, id: 'prefill', prefilling: 1 },
    { ...sample, generating: 1 },
  ];

  view.activity.detailError = 'invalid-data';
  await vi.advanceTimersByTimeAsync(20);

  const expected = [
    'In use',
    'Queued',
    'Processing input',
    'Generating',
    'On disk',
    'Pinned',
    'Cache hits',
    '76 %',
    'Could not retrieve per-model activity',
  ];

  for (const label of expected) {
    expect(view.root.textContent).toContain(label);
  }

  getByRole(view.root, 'button', 'Next').click();

  await vi.advanceTimersByTimeAsync(20);

  expect(view.root.textContent).toContain('context tokens');
  expect(view.root.textContent).toContain('Read only');
  expect(view.root.textContent).toContain('Loading…');
  getByRole(view.root, 'button', 'Previous').click();

  view.activity.cache = null;
  view.activity.average = null;
  view.activity.memory = view.snapshot.limit;

  await vi.advanceTimersByTimeAsync(5000);

  expect(view.root.textContent).not.toContain('76 %');
  getByRole(view.root, 'button', 'Models').click();

  await vi.advanceTimersByTimeAsync(20);

  expect(view.root.textContent).not.toContain('Pinned');
  expect(view.root.textContent).not.toContain('On disk');

  const graph = getByRole(view.root, 'group', 'Server output over the last 60 seconds');

  expect(graph.textContent).toContain('No data');
  expect(graph.textContent).toContain('Peak —');

  view.snapshot.limit = 0;

  getByRole(view.root, 'button', 'Refresh').click();

  await vi.advanceTimersByTimeAsync(20);

  expect(view.root.textContent).not.toContain('Infinity');
});

it('stops polling pending operations while hidden and reconciles an interrupted operation', async () => {
  vi.useFakeTimers();

  const view = setup();
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  const bridge = vi.spyOn(view.host, 'serviceRequest');

  await vi.advanceTimersByTimeAsync(20);

  document.dispatchEvent(new Event('visibilitychange'));

  getByRole(view.root, 'button', 'Load alpha').click();

  await vi.advanceTimersByTimeAsync(20);

  getByRole(view.root, 'button', 'Load').click();

  await vi.advanceTimersByTimeAsync(2100);

  expect(view.commands).toHaveLength(1);

  hidden.mockReturnValue(true);
  document.dispatchEvent(new Event('visibilitychange'));
  bridge.mockClear();

  await vi.advanceTimersByTimeAsync(5000);

  expect(bridge).not.toHaveBeenCalled();

  view.snapshot.job = null;
  hidden.mockReturnValue(false);
  document.dispatchEvent(new Event('visibilitychange'));

  await vi.advanceTimersByTimeAsync(20);

  expect(view.root.textContent).toContain('Outcome unknown');
  expect(view.commands).toHaveLength(1);
});

it('discards a double confirmation and an uncertain bridge write without retrying', async () => {
  const view = setup();

  view.snapshot.models = view.snapshot.models.map((model) => ({ ...model, loaded: true }));

  await flush();

  getByRole(view.root, 'button', 'Unload alpha').click();

  await flush();

  const button = getByRole(view.root, 'button', 'Unload');
  const bridge = vi.spyOn(view.host, 'serviceRequest').mockRejectedValueOnce(new Error('lost'));

  button.click();
  button.click();

  await flush();

  expect(bridge.mock.calls.filter(([request]) => request.method === 'POST')).toHaveLength(1);
  expect(view.root.textContent).toContain('Outcome unknown');
});

function modelActions(root: ParentNode) {
  return queryAllByRole(root, 'button')
    .map((button) => button.getAttribute('aria-label'))
    .filter((label) => label?.startsWith('Load ') || label?.startsWith('Unload '));
}

it('filters before pagination and keeps hidden helpers read-only', async () => {
  const { root, snapshot } = setup();
  const [first] = snapshot.models;

  assert.isDefined(first);

  snapshot.models = [
    ...Array.from({ length: 6 }, (_, index) => ({ ...first, id: `model-${index}` })),
    { ...first, actionable: false, chat: false, hidden: 'restricted', id: 'draft' },
  ];

  await flush();

  getByRole(root, 'button', 'Next').click();

  await flush();

  getByRole(root, 'button', 'Load model-5').click();

  await flush();

  getByRole(root, 'tab', 'Hidden · 1').click();

  await flush();

  expect(root.textContent).toContain('Hidden in oMLX · Read only');
  expect(queryAllByRole(root, 'button', 'Configure model draft')).toHaveLength(0);
  expect(queryAllByRole(root, 'button', 'Next')).toHaveLength(0);
  expect(getByRole(root, 'button', 'Load draft')).toHaveProperty('disabled', true);
  getByRole(root, 'tab', 'Visible · 6').click();

  await flush();

  expect(getByRole(root, 'button', 'Load model-0')).toHaveProperty('disabled', false);
  expect(queryAllByRole(root, 'button', 'Load')).toHaveLength(0);
});

it('pages the ordered inventory locally in groups of five and clears off-page confirmations', async () => {
  const view = setup();
  const first = view.snapshot.models[0];

  assert.isDefined(first);

  view.snapshot.models = Array.from({ length: 11 }, (_, index) => ({
    ...first,
    id: `model-${index}`,
    loaded: index === 10,
  }));

  view.snapshot.loaded = 1;
  view.snapshot.total = 11;

  await flush();

  const requests = vi.spyOn(view.host, 'serviceRequest');
  const button = (name: string) => getByRole(view.root, 'button', name);

  expect(view.root.textContent).toContain('1 of 11 in memory');
  expect(getByRole(view.root, 'status').textContent).toBe('Page 1 of 3');
  expect(button('Previous')).toHaveProperty('disabled', true);

  expect(modelActions(view.root)).toEqual([
    'Unload model-10',
    'Load model-0',
    'Load model-1',
    'Load model-2',
    'Load model-3',
  ]);

  button('Load model-3').click();

  await flush();

  expect(getByRole(view.root, 'alert').textContent).toContain('model-3');
  button('Next').click();

  await flush();

  expect(modelActions(view.root)).toEqual([
    'Load model-4',
    'Load model-5',
    'Load model-6',
    'Load model-7',
    'Load model-8',
  ]);

  button('Next').click();

  await flush();

  expect(modelActions(view.root)).toEqual(['Load model-9']);
  view.state.locale('es');

  await flush();

  expect(getByRole(view.root, 'status').textContent).toBe(translate('es', 'models.page', { page: 3, pages: 3 }));
  expect(button(`${translate('es', 'models.load')} model-9`)).toBeDefined();
  view.state.locale('en');

  await flush();

  expect(getByRole(view.root, 'status').textContent).toBe('Page 3 of 3');
  expect(button('Load model-9')).toBeDefined();
  expect(button('Next')).toHaveProperty('disabled', true);
  button('Previous').click();

  await flush();

  expect(getByRole(view.root, 'status').textContent).toBe('Page 2 of 3');
  button('Previous').click();

  await flush();

  expect(queryAllByRole(view.root, 'alert')).toHaveLength(0);
  expect(button('Load model-3')).toHaveProperty('disabled', false);
  expect(requests).not.toHaveBeenCalled();
});

it('keeps the current page through activity updates and clamps it when the inventory shrinks', async () => {
  vi.useFakeTimers();

  const view = setup();
  const first = view.snapshot.models[0];

  assert.isDefined(first);
  view.snapshot.models = Array.from({ length: 11 }, (_, index) => ({ ...first, id: `model-${index}` }));
  view.snapshot.total = 11;

  const button = (name: string) => getByRole(view.root, 'button', name);

  await vi.advanceTimersByTimeAsync(20);

  button('Next').click();

  await vi.advanceTimersByTimeAsync(20);

  button('Next').click();

  await vi.advanceTimersByTimeAsync(20);

  expect(button('Load model-10')).toBeDefined();

  view.activity.loaded = ['model-10'];

  await vi.advanceTimersByTimeAsync(5000);

  expect(button('Load model-9')).toBeDefined();
  expect(getByRole(view.root, 'status').textContent).toBe('Page 3 of 3');

  view.snapshot.models.length = 10;
  view.snapshot.total = 10;
  view.activity.loaded = [];

  button('Refresh').click();

  await vi.advanceTimersByTimeAsync(20);

  expect(getByRole(view.root, 'status').textContent).toBe('Page 2 of 2');
  expect(button('Load model-9')).toBeDefined();

  view.snapshot.models.length = 5;
  view.snapshot.total = 5;

  button('Refresh').click();

  await vi.advanceTimersByTimeAsync(20);

  expect(queryAllByRole(view.root, 'button', 'Next')).toHaveLength(0);
  expect(queryAllByRole(view.root, 'button', 'Previous')).toHaveLength(0);
  expect(button('Load model-0')).toBeDefined();
  expect(button('Load model-4')).toBeDefined();
});

it('moves busy and resident models first without losing full names or server order within groups', async () => {
  vi.useFakeTimers();

  const view = setup();
  const first = view.snapshot.models[0];
  const long = 'mlx-community/Long-Model-Name-With-Many-Parts-And-A-Quantization-Suffix-4bit';

  assert.isDefined(first);

  view.snapshot.models = [
    { ...first, id: 'disk' },
    { ...first, id: long, loaded: true },
    { ...first, id: 'alpha' },
    { ...first, id: 'busy', loaded: true },
  ];

  view.activity.models = [{
    active: 1,
    elapsed: 1,
    generated: 5,
    generating: 1,
    id: 'busy',
    prefilling: 0,
    prompt: 10,
    speed: 5,
    waiting: 0,
  }];

  view.activity.active = 1;

  await vi.advanceTimersByTimeAsync(20);

  expect(modelActions(view.root)).toEqual(['Unload busy', `Unload ${long}`, 'Load disk', 'Load alpha']);
  expect(view.root.textContent).toContain(long);

  view.activity.models = [];
  view.activity.active = 0;
  view.activity.loaded = ['alpha', long];

  await vi.advanceTimersByTimeAsync(1000);

  expect(modelActions(view.root)).toEqual([`Unload ${long}`, 'Unload alpha', 'Load disk', 'Load busy']);
});

it('shows generation, request details and the queue on the resident model', async () => {
  const view = setup();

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

  await flush();

  expect(view.root.textContent).toContain('Generating');
  expect(view.root.textContent).toContain('48.6 tok/s');
  expect(view.root.textContent).toContain('584 tokens');
  expect(view.root.textContent).toContain('View activity');
  expect(view.root.textContent).toContain('Active: 1');
  expect(getByRole(view.root, 'button', 'Unload alpha').hasAttribute('disabled')).toBe(true);
});

it('keeps the idle graph visible with an empty inventory', async () => {
  const view = setup();

  view.snapshot.models = [];
  view.snapshot.total = 0;

  await flush();

  expect(view.root.textContent).toContain('No models found');
  expect(view.root.textContent).toContain('0 of 0 in memory');
  expect(view.root.textContent).toContain('Idle');
  expect(view.root.textContent).toContain('0 tok/s');
});

it('drops the confirmation if a model loads elsewhere and stops polling outside Models', async () => {
  vi.useFakeTimers();

  onTestFinished(() => {
    vi.useRealTimers();
  });

  const view = setup();

  await vi.advanceTimersByTimeAsync(20);

  getByRole(view.root, 'button', 'Load alpha').click();

  await vi.advanceTimersByTimeAsync(20);

  expect(getByRole(view.root, 'alert').textContent).toContain('Load alpha');

  view.activity.loaded = ['alpha'];

  await vi.advanceTimersByTimeAsync(5000);

  expect(view.state.polls).toBe(2);
  expect(queryAllByRole(view.root, 'alert')).toHaveLength(0);
  expect(getByRole(view.root, 'button', 'Unload alpha').hasAttribute('disabled')).toBe(false);
  expect(view.commands).toEqual([]);
  getByRole(view.root, 'tab', 'Server').click();

  await vi.advanceTimersByTimeAsync(10_000);

  expect(view.state.polls).toBe(2);
});

it('confirms a single load inline, cancels without writing and reconciles the pending job', async () => {
  const view = setup();

  await flush();

  getByRole(view.root, 'button', 'Load alpha').click();

  await flush();

  expect(view.root.textContent).toContain('Load alpha on https://example.test?');
  getByRole(view.root, 'button', 'Cancel').click();

  await flush();

  expect(view.commands).toEqual([]);
  getByRole(view.root, 'button', 'Load alpha').click();

  await flush();

  getByRole(view.root, 'button', 'Load').click();

  await flush();

  expect(view.commands).toEqual([{ action: 'load', id: 'alpha', origin: view.snapshot.origin }]);
  expect(view.root.textContent).toContain('Waiting for oMLX');
  expect(getByRole(view.root, 'button', 'Load alpha').hasAttribute('disabled')).toBe(true);

  view.snapshot.models = view.snapshot.models.map((m) => ({ ...m, loaded: true }));
  view.snapshot.loaded = 1;

  const [input] = view.commands;

  assert.isDefined(input);
  view.snapshot.job = { command: input, error: null, jobId: 'test', status: 'done' };

  getByRole(view.root, 'button', 'Refresh').click();

  await flush();

  expect(view.root.textContent).toContain('Loaded alpha');
  expect(getByRole(view.root, 'button', 'Unload alpha').hasAttribute('disabled')).toBe(false);
});

it('marks the previous list stale and blocks changes on transport failure', async () => {
  const view = setup();

  await flush();

  view.state.fail = true;
  getByRole(view.root, 'button', 'Refresh').click();

  await flush();

  expect(view.root.textContent).toContain('Last known state');
  expect(getByRole(view.root, 'button', 'Load alpha').hasAttribute('disabled')).toBe(true);
  expect(view.commands).toEqual([]);
});

it('retains stale inventory only for transient read errors and drops it on authentication failure', async () => {
  const view = setup();

  await flush();

  view.snapshot.models = [];
  view.snapshot.inventoryError = 'timeout';
  getByRole(view.root, 'button', 'Refresh').click();

  await flush();

  expect(view.root.textContent).toContain('Last known state');
  expect(getByRole(view.root, 'button', 'Load alpha').hasAttribute('disabled')).toBe(true);
  view.snapshot.inventoryError = 'unauthorized';
  getByRole(view.root, 'button', 'Refresh').click();

  await flush();

  expect(view.root.textContent).toContain('oMLX rejected the key');
  expect(view.root.textContent).not.toContain('alpha');
});

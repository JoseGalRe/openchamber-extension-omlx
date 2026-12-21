import { expect, it, vi } from 'vite-plus/test';

import { setup } from 'frames/testing/frame/frame.tsx';
import { flush, getByRole } from 'frames/testing/testing.ts';
import spanish from 'openchamber/i18n/locales/es.json' with { type: 'json' };

it('combines simultaneous generation rates and marks incomplete measurements as unavailable', async () => {
  vi.useFakeTimers();

  const view = setup();

  const model = {
    active: 1,
    elapsed: 3,
    generated: 60,
    generating: 1,
    id: 'alpha',
    prefilling: 0,
    prompt: 100,
    speed: 20,
    waiting: 0,
  };

  view.activity.active = 2;
  view.activity.models = [model, { ...model, id: 'beta', speed: 10 }];
  await vi.advanceTimersByTimeAsync(20);

  const graph = getByRole(view.root, 'group', 'Server output over the last 60 seconds');

  expect(graph.textContent).toContain('30 tok/s');
  expect(graph.textContent).toContain('Peak 30 tok/s');

  view.activity.models = [model, { ...model, id: 'beta', speed: null }];

  await vi.advanceTimersByTimeAsync(1000);

  expect(graph.textContent).toContain('No data');
  view.activity.models = [model];

  await vi.advanceTimersByTimeAsync(1000);

  expect(graph.textContent).toContain('No data');
  view.activity.models = [{ ...model, active: 2, generating: 0, prefilling: 2, speed: null }];

  await vi.advanceTimersByTimeAsync(1000);

  expect(graph.textContent).toContain('0 tok/s');
  expect(graph.textContent).not.toContain('Idle');

  view.activity.active = 0;
  view.activity.waiting = 1;
  view.activity.models = [];

  await vi.advanceTimersByTimeAsync(1000);

  expect(graph.textContent).toContain('Queued');
});

it('scales the output axis above the measured peak and translates the chart in place', async () => {
  const view = setup();

  view.activity.average = null;
  view.activity.active = 1;

  view.activity.models = [{
    active: 1,
    elapsed: 1,
    generated: 97,
    generating: 1,
    id: 'alpha',
    prefilling: 0,
    prompt: 100,
    speed: 97.5,
    waiting: 0,
  }];

  await flush();

  const graph = getByRole(view.root, 'group', 'Server output over the last 60 seconds');

  expect(graph.textContent).toContain('Peak 97.5 tok/s');
  expect(graph.textContent).toContain('100');
  view.state.locale('es-ES');

  await flush();

  expect(getByRole(view.root, 'group', spanish.activity.history)).toBe(graph);
  expect(graph.textContent).toContain(`${spanish.activity.peak} 97,5 tok/s`);
});

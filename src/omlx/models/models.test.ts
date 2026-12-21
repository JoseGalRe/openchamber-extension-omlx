import { expect, it } from 'vite-plus/test';

import { canChange, snapshot } from './models.ts';

it('requires confirmed idle state across the inventory before offering a residency change', () => {
  const model = { actionable: true, chat: true, id: 'demo', loaded: false, loading: false, pinned: false };

  const view = snapshot.parse({
    active: 0,
    catalogError: null,
    defaultModel: null,
    inventoryError: null,
    job: null,
    limit: 1024,
    loaded: 0,
    memory: 0,
    models: [model],
    origin: 'https://demo.test',
    statusError: null,
    total: 1,
    version: null,
  });

  expect(canChange(view, model)).toBe(true);
  expect(canChange({ ...view, active: null }, model)).toBe(false);
  expect(canChange({ ...view, active: 1 }, model)).toBe(false);
  expect(canChange({ ...view, statusError: 'timeout' }, model)).toBe(false);

  const loading = { ...model, id: 'other', loading: true };

  expect(canChange({ ...view, models: [model, loading], total: 2 }, model)).toBe(false);
  expect(canChange(view, { ...model, loaded: true, pinned: true })).toBe(false);
});

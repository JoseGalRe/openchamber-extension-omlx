import { expect, it, vi } from 'vite-plus/test';

import { setup } from 'frames/testing/frame/frame.tsx';
import { chooseOption, flush, getByRole, queryAllByRole, typeInto } from 'frames/testing/testing.ts';
import spanish from 'openchamber/i18n/locales/es.json' with { type: 'json' };

import type { Acceleration } from 'omlx/acceleration/acceleration.types.ts';
import type { Policy } from 'omlx/policy/policy.types.ts';

const acceleration: Acceleration = {
  choices: ['demo-dflash2'],
  failed: false,
  issue: null,
  revision: 'a'.repeat(64),
  tuning: { block: null, draft: null, enabled: false, group: 64, quant: 4, verify: null },
};

const before = { acceleration, alias: null, defaultModel: null, id: 'alpha', loaded: true, pinned: false, ttl: null };

async function open(model: Policy = before) {
  const view = setup();

  await flush();

  const call = vi.spyOn(view.host, 'serviceRequest');

  getByRole(view.root, 'button', 'Configure model alpha').click();

  await flush();

  const dialog = getByRole(view.root, 'dialog', 'alpha');
  const button = (name: string) => getByRole(dialog, 'button', name);

  async function click(name: string) {
    button(name).click();

    await flush();
  }

  call.mockResolvedValueOnce({ body: JSON.stringify(model), status: 200 });
  getByRole(dialog, 'tab', 'oMLX server').click();

  await flush();

  return { ...view, button, call, click, dialog };
}

it('reviews DFlash by itself and refreshes residency after a single confirmed change', async () => {
  const { button, call, click, dialog, field, state } = await open();
  const toggle = () => getByRole(dialog, 'switch', 'Enable DFlash');

  await typeInto(field('API alias'), 'demo');

  expect(toggle()).toHaveProperty('disabled', true);

  await click('Discard changes');

  toggle().click();

  await flush();

  expect(button('Review changes')).toHaveProperty('disabled', true);
  expect(field('API alias').disabled).toBe(true);
  expect(dialog.textContent).toContain('Choose a draft model to enable DFlash.');

  await chooseOption(dialog, 'Draft model', 'demo-dflash2');
  await chooseOption(dialog, 'Quantization at load time', '8 bits');
  await chooseOption(dialog, 'Verification', 'Adaptive');
  await chooseOption(dialog, 'Quantization group size', '128');
  await chooseOption(dialog, 'Block size', '4');
  await click('Review changes');

  expect(dialog.textContent).toContain('None → demo-dflash2');
  expect(dialog.textContent).toContain('4 bits → 8 bits');
  expect(dialog.textContent).toContain('Automatic → 4');
  expect(dialog.textContent).toContain('oMLX will unload this model.');
  expect(call).toHaveBeenCalledTimes(1);
  state.locale('es');

  await flush();

  expect(dialog.textContent).toContain(spanish.acceleration.unload);
  state.locale('en');

  await flush();

  await click('Cancel');
  await click('Review changes');

  const tuning = { block: 4, draft: 'demo-dflash2', enabled: true, group: 128, quant: 8, verify: 'adaptive' };
  const saved = { ...before, acceleration: { ...acceleration, tuning }, loaded: false };

  call.mockResolvedValueOnce({ body: JSON.stringify(saved), status: 200 });

  const confirm = button('Apply to server');

  confirm.click();
  confirm.click();

  await flush();

  expect(call.mock.calls.filter(([request]) => request.method === 'POST')).toHaveLength(2);
  expect(JSON.parse(call.mock.calls[1]?.[0].body ?? '')).toEqual({ before, tuning });
  expect(call.mock.calls[2]?.[0].path).toContain('/snapshot');
  expect(dialog.textContent).toContain('Server settings saved and verified.');
  expect(dialog.textContent).toContain('None → demo-dflash2');
});

it('explains automatic reloads and changes to active profiles', async () => {
  const { click, dialog } = await open({ ...before, active: 'coding', pinned: true });

  await chooseOption(dialog, 'Verification', 'Fixed');
  await click('Review changes');
  expect(dialog.textContent).toContain('try to load it again');
  expect(dialog.textContent).toContain('update the active profile');
});

it('explains the next load on disk and recognizes the older fixed verification mode', async () => {
  const tuning = { ...acceleration.tuning, verify: 'off' } as const;
  const { click, dialog } = await open({ ...before, acceleration: { ...acceleration, tuning }, loaded: false });

  await chooseOption(dialog, 'Quantization at load time', 'No quantization');
  await chooseOption(dialog, 'Verification', 'Adaptive');
  await click('Review changes');
  expect(dialog.textContent).toContain('Fixed → Adaptive');
  expect(dialog.textContent).toContain('The model will stay on disk.');
  expect(dialog.textContent).toContain('4 bits → No quantization');
});

it('shows compatibility errors without exposing controls for a blocked model', async () => {
  const { dialog } = await open({ ...before, acceleration: { ...acceleration, failed: true, issue: 'conflict' } });

  expect(dialog.textContent).toContain('Check MTP');
  expect(dialog.textContent).toContain('The last draft load failed.');
  expect(queryAllByRole(dialog, 'switch', 'Enable DFlash')).toHaveLength(0);
});

it('keeps the switch disabled without hidden checkpoints', async () => {
  const { dialog } = await open({ ...before, acceleration: { ...acceleration, choices: [] } });

  expect(dialog.textContent).toContain('No eligible hidden draft models.');
  expect(getByRole(dialog, 'switch', 'Enable DFlash')).toHaveProperty('disabled', true);
});

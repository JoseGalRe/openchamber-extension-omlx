import { assert, expect, it, vi } from 'vite-plus/test';

import { setup } from 'frames/testing/frame/frame.tsx';
import { chooseOption, flush, getByRole, queryAllByRole, typeInto } from 'frames/testing/testing.ts';
import spanish from 'openchamber/i18n/locales/es.json' with { type: 'json' };

import type { GuestRequestResult } from '@openchamber/sdk';

it('edits chat defaults independently, preserving zero and unsaved drafts across model changes', async () => {
  const view = setup();
  const first = view.snapshot.models[0];

  assert.isDefined(first);
  first.reasoningLevels = ['off', 'low', 'high'];
  view.snapshot.models.push({ ...first, context: 128, id: 'beta', reasoningLevels: [] });

  await flush();

  const button = (name: string) => getByRole(view.root, 'button', name);

  expect(queryAllByRole(view.root, 'tab', 'Chat')).toHaveLength(0);
  button('Configure chat for alpha').click();

  await flush();

  expect(getByRole(view.root, 'dialog', 'alpha')).toHaveProperty('open', true);
  expect(view.root.textContent).toContain('Input: text');
  expect(button('Test tools')).toHaveProperty('disabled', true);

  await typeInto(view.field('Temperature'), '0');
  await typeInto(view.field('Adjust Top P'), '0.4');
  await typeInto(view.field('Seed'), '17');
  await typeInto(view.field('Seed'), '');
  await typeInto(view.field('Seed'), '3');
  await chooseOption(view.root, 'Effort', 'low');
  await chooseOption(view.root, 'Effort', 'Inherit');
  await chooseOption(view.root, 'Effort', 'high');

  const sequences = 'Stop sequences (up to four lines, 128 characters each)';
  const stop = getByRole(view.root, 'textarea', sequences);

  assert.instanceOf(stop, HTMLTextAreaElement);
  stop.value = 'end\nhalt';
  stop.dispatchEvent(new Event('input', { bubbles: true }));

  await flush();

  getByRole(view.root, 'switch', 'Show in OpenCode').click();

  await flush();

  button('Close and keep draft').click();

  await flush();

  expect(queryAllByRole(view.root, 'dialog')).toHaveLength(0);
  expect(view.root.textContent).toContain('Draft');
  button('Configure chat for beta').click();

  await flush();

  expect(view.root.textContent).not.toContain('Reasoning');
  expect(view.field('Temperature').value).toBe('');

  await typeInto(view.field('Output tokens'), '129');

  expect(getByRole(view.root, 'alert').textContent).toContain('Check the ranges');
  expect(button('Save')).toHaveProperty('disabled', true);
  button('Discard').click();

  await flush();

  button('Close and keep draft').click();

  await flush();

  button('Configure chat for alpha').click();

  await flush();

  expect(view.field('Temperature').value).toBe('0');
  expect(view.field('Top P').value).toBe('0.4');
  button('Inherit Seed').click();

  await flush();

  const edit = {
    id: 'alpha',
    parameters: { reasoning_effort: 'high', stop: ['end', 'halt'], temperature: 0, top_p: 0.4 },
    revision: 0,
    visible: false,
  };

  const call = vi.spyOn(view.host, 'serviceRequest').mockResolvedValueOnce({
    body: JSON.stringify({ ...edit, revision: 1, tools: false }),
    status: 200,
  });

  button('Save').click();
  button('Save').click();

  await flush();

  expect(call).toHaveBeenCalledTimes(1);
  expect(call.mock.calls[0]?.[0]).toMatchObject({ method: 'POST', path: '/servers/1/1/chat' });
  expect(JSON.parse(call.mock.calls[0]?.[0].body ?? '')).toEqual(edit);
  expect(getByRole(view.root, 'status').textContent).toContain('Saved');
  expect(button('Save')).toHaveProperty('disabled', true);

  button('Inherit all').click();

  await flush();

  expect(view.field('Temperature').value).toBe('');

  const reopened = getByRole(view.root, 'textarea', sequences);

  expect(reopened).toHaveProperty('value', '');
  reopened.dispatchEvent(new Event('input', { bubbles: true }));

  await flush();

  call.mockResolvedValueOnce({ body: JSON.stringify({ error: 'stale' }), status: 409 });
  button('Save').click();

  await flush();

  expect(getByRole(view.root, 'alert').textContent).toContain('changed');
  expect(button('Save')).toHaveProperty('disabled', false);
});

it('blocks diagnostics while loading or generating but allows local edits', async () => {
  const view = setup();
  const first = view.snapshot.models[0];

  assert.isDefined(first);
  first.loaded = true;
  first.loading = true;
  view.snapshot.models.push({ ...first, id: 'beta', loading: false });
  view.activity.active = 1;

  await flush();

  const button = (name: string) => getByRole(view.root, 'button', name);

  for (const id of ['alpha', 'beta']) {
    button(`Configure chat for ${id}`).click();

    await flush();

    expect(button('Test tools')).toHaveProperty('disabled', true);
    await typeInto(view.field('Local context'), '2048');
    expect(button('Save')).toHaveProperty('disabled', false);
    button('Close and keep draft').click();

    await flush();
  }
});

it('confirms tool probes, localizes pending results and rejects mismatched replies', async () => {
  const view = setup();
  const first = view.snapshot.models[0];

  assert.isDefined(first);
  first.loaded = true;
  first.images = true;

  await flush();

  getByRole(view.root, 'button', 'Configure chat for alpha').click();

  await flush();

  const button = (name: string) => getByRole(view.root, 'button', name);
  const call = vi.spyOn(view.host, 'serviceRequest');
  const result = Promise.withResolvers<GuestRequestResult>();

  button('Test tools').click();

  await flush();

  expect(getByRole(view.root, 'alert').textContent).toContain('alpha on Mac');
  expect(call).not.toHaveBeenCalled();
  button('Cancel').click();

  await flush();

  button('Test tools').click();

  await flush();

  call.mockReturnValueOnce(result.promise);
  button('Run test').click();

  await flush();

  expect(call.mock.calls[0]?.[0].path).toBe('/servers/1/1/probe');
  expect(getByRole(view.root, 'status').textContent).toContain('Testing');
  view.state.locale('es');

  await flush();

  expect(getByRole(view.root, 'status').textContent).toContain(spanish.chat.testing);

  const cancel = new Event('cancel', { cancelable: true });

  getByRole(view.root, 'dialog', 'alpha').dispatchEvent(cancel);
  expect(cancel.defaultPrevented).toBe(true);

  const saved = { id: 'alpha', parameters: {}, revision: 1, tools: true, visible: true };

  result.resolve({ body: JSON.stringify(saved), status: 200 });

  await flush();

  expect(getByRole(view.root, 'status').textContent).toContain(spanish.chat.verified);
  view.state.locale('en');

  await flush();

  expect(getByRole(view.root, 'status').textContent).toContain('verified and enabled');
  button('Test tools').click();

  await flush();

  call.mockResolvedValueOnce({ body: JSON.stringify({ ...saved, revision: 2, tools: false }), status: 200 });
  button('Run test').click();

  await flush();

  expect(getByRole(view.root, 'status').textContent).toContain('verification failed');
  await typeInto(view.field('Temperature'), '1');
  call.mockResolvedValueOnce({ body: JSON.stringify(saved), status: 200 });
  button('Save').click();

  await flush();

  expect(getByRole(view.root, 'alert')).toBeDefined();
  expect(view.field('Temperature').value).toBe('1');
});

it('keeps a dirty draft when refresh and save race, and requires discarding a conflicting revision', async () => {
  const view = setup();
  const first = view.snapshot.models[0];

  assert.isDefined(first);

  await flush();

  getByRole(view.root, 'button', 'Configure chat for alpha').click();

  await flush();

  await typeInto(view.field('Temperature'), '0.6');

  const call = vi.spyOn(view.host, 'serviceRequest');
  const refresh = getByRole(view.root, 'button', 'Refresh');

  first.settings = { id: first.id, parameters: { temperature: 0 }, revision: 1, tools: false, visible: true };
  refresh.click();
  refresh.click();
  getByRole(view.root, 'button', 'Save').click();

  await flush();

  expect(call.mock.calls.map(([request]) => request.path)).toEqual([
    '/servers',
    '/servers/1/1/snapshot',
    '/servers/1/1/activity',
  ]);

  expect(view.field('Temperature').value).toBe('0.6');
  expect(getByRole(view.root, 'alert').textContent).toContain('changed');
  expect(getByRole(view.root, 'button', 'Save')).toHaveProperty('disabled', true);
  getByRole(view.root, 'button', 'Discard').click();

  await flush();

  expect(view.field('Temperature').value).toBe('0');
});

it('ignores a late settings response after the panel closes', async () => {
  const view = setup();
  const pending = Promise.withResolvers<GuestRequestResult>();

  await flush();

  getByRole(view.root, 'button', 'Configure chat for alpha').click();

  await flush();

  await typeInto(view.field('Temperature'), '0.5');
  vi.spyOn(view.host, 'serviceRequest').mockReturnValueOnce(pending.promise);
  getByRole(view.root, 'button', 'Save').click();

  await flush();

  view.dispose();

  pending.resolve({ body: '{}', status: 409 });

  await flush();

  expect(view.root.textContent).toBe('');
});

it('only offers chat settings for eligible models, including those hidden locally', async () => {
  const view = setup();
  const first = view.snapshot.models[0];

  assert.isDefined(first);
  view.snapshot.models.push({ ...first, chat: false, id: 'embed' });
  first.settings = { id: first.id, parameters: {}, revision: 1, tools: false, visible: false };

  await flush();

  expect(queryAllByRole(view.root, 'button', 'Configure chat for embed')).toHaveLength(0);
  expect(view.root.textContent).toContain('Hidden in OpenCode');
  getByRole(view.root, 'button', 'Configure chat for alpha').click();

  await flush();

  expect(getByRole(view.root, 'switch', 'Show in OpenCode').getAttribute('aria-checked')).toBe('false');
  expect(view.root.textContent).toContain('Estimated context');
});

it('limits the local window to the server and the output to the local window, showing native capacity separately', async () => {
  const view = setup();
  const first = view.snapshot.models[0];

  assert.isDefined(first);
  first.context = 524_288;
  first.nativeContext = 1_048_576;
  first.output = 32_768;

  await flush();

  const button = (name: string) => getByRole(view.root, 'button', name);

  button('Configure chat for alpha').click();

  await flush();

  const dialog = getByRole(view.root, 'dialog', 'alpha');
  const context = view.field('Local context');
  const output = view.field('Output tokens');

  expect(dialog.textContent).toContain('Native: 1,048,576');
  expect(dialog.textContent).toContain('oMLX output: 32,768');
  expect(dialog.textContent).toContain('oMLX context: 524,288');
  expect(dialog.dispatchEvent(new Event('cancel', { cancelable: true }))).toBe(true);
  expect(context.max).toBe('524288');
  expect(context.placeholder).toBe('524288');
  expect(output.placeholder).toBe('4096');

  await typeInto(context, '8192');

  expect(output.placeholder).toBe('2048');
  expect(output.value).toBe('');

  await typeInto(context, '1048576');

  expect(button('Save')).toHaveProperty('disabled', true);

  await typeInto(view.field('Adjust Local context'), '16384');

  expect(context.value).toBe('16384');
  expect(output.max).toBe('16384');

  await typeInto(output, '32768');

  expect(button('Save')).toHaveProperty('disabled', true);

  await typeInto(output, '4096');

  expect(button('Save')).toHaveProperty('disabled', false);
  button('Inherit Local context').click();

  await flush();

  expect(output.max).toBe('524288');
  expect(output.value).toBe('4096');
  button('Inherit all').click();

  await flush();

  expect(output.value).toBe('');
  expect(button('Save')).toHaveProperty('disabled', true);
});

import { assert, expect, it, vi } from 'vite-plus/test';

import { setup } from 'frames/testing/frame/frame.tsx';
import { flush, getByLabelText, getByRole, queryAllByRole, typeInto } from 'frames/testing/testing.ts';
import spanish from 'openchamber/i18n/locales/es.json' with { type: 'json' };

import type { GuestRequestResult } from '@openchamber/sdk';

const before = { alias: null, defaultModel: 'beta', id: 'alpha', loaded: false, pinned: false, ttl: null };
const read = { body: JSON.stringify(before), status: 200 };

async function open(active = 0) {
  const view = setup();

  view.activity.active = active;
  view.snapshot.models.push({ actionable: true, chat: true, id: 'beta', loaded: false, loading: false, pinned: false });

  await flush();

  const call = vi.spyOn(view.host, 'serviceRequest');

  getByRole(view.root, 'button', 'Configure model alpha').click();

  await flush();

  const dialog = getByRole(view.root, 'dialog', 'alpha');
  const button = (name: string) => getByRole(dialog, 'button', name);
  const tab = (name: string) => getByRole(dialog, 'tab', name);

  expect(tab('OpenCode').getAttribute('aria-selected')).toBe('true');
  expect(call).not.toHaveBeenCalled();

  return { ...view, button, call, dialog, tab };
}

it('keeps a recipe on cancel and sends only the reviewed replacement once', async () => {
  const { button, call, dialog, state, tab } = await open();
  const original = { ...before, active: 'code', generation: { top_k: 20 } };
  const after = { ...original, generation: { temperature: 0.3 } };
  const source = { recipe: 'omlx-recipe:1:example' };
  const reply = { body: JSON.stringify(after), status: 200 };

  call.mockResolvedValueOnce({ body: JSON.stringify(original), status: 200 });
  tab('oMLX server').click();

  await flush();

  const server = getByRole(dialog, 'region', 'oMLX server');

  getByRole(server, 'summary', 'Recipes').click();

  const recipe = getByRole(server, 'textarea', 'oMLX recipe');

  assert.instanceOf(recipe, HTMLTextAreaElement);
  expect(button('Analyze recipe')).toHaveProperty('disabled', true);
  recipe.value = `  ${source.recipe}  `;
  recipe.dispatchEvent(new Event('input', { bubbles: true }));

  await flush();

  const pending = Promise.withResolvers<GuestRequestResult>();
  const analyze = button('Analyze recipe');

  call.mockReturnValueOnce(pending.promise);
  analyze.click();
  analyze.click();

  await flush();

  expect(getByRole(dialog, 'status').textContent).toContain('without applying');
  expect(call).toHaveBeenCalledTimes(2);
  expect(JSON.parse(call.mock.calls[1]?.[0].body ?? '')).toEqual({ id: 'alpha', original, source });
  pending.resolve(reply);

  await flush();

  expect(server.textContent).toContain('20 → Inherit');
  expect(server.textContent).toContain('Inherit → 0.3');
  expect(server.textContent).toContain('clear its selection');
  state.locale('es');

  await flush();

  expect(server.textContent).toContain(spanish.replacement['recipe-impact']);
  state.locale('en');

  await flush();

  button('Cancel').click();

  await flush();

  expect(getByRole(server, 'textarea', 'oMLX recipe')).toHaveProperty('value', `  ${source.recipe}  `);
  expect(call).toHaveBeenCalledTimes(2);
  call.mockResolvedValueOnce(reply);
  button('Analyze recipe').click();

  await flush();

  call.mockResolvedValueOnce(reply);

  const apply = button('Apply recipe');

  apply.click();
  apply.click();

  await flush();

  expect(JSON.parse(call.mock.calls[3]?.[0].body ?? '')).toEqual({ after, before: original, source });
  expect(server.textContent).toContain('Previous settings');
  expect(getByRole(server, 'textarea', 'oMLX recipe')).toHaveProperty('value', '');
});

it('reviews reset effects, reports stale previews and refreshes without applying them', async () => {
  const { button, call, dialog, tab } = await open();
  const original = { ...before, active: 'code', alias: 'studio', ttl: 120 };

  call.mockResolvedValueOnce({ body: JSON.stringify(original), status: 200 });
  tab('oMLX server').click();

  await flush();

  const server = getByRole(dialog, 'region', 'oMLX server');

  getByRole(server, 'summary', 'Restore defaults').click();
  call.mockResolvedValueOnce({ body: JSON.stringify({ error: 'stale' }), status: 502 });
  button('Review reset').click();

  await flush();

  expect(getByRole(dialog, 'alert').textContent).toContain('server or model changed');
  call.mockResolvedValueOnce({ body: JSON.stringify(original), status: 200 });
  button('Refresh').click();

  await flush();

  call.mockResolvedValueOnce(read);
  button('Review reset').click();

  await flush();

  expect(server.textContent).toContain('code → None');
  expect(server.textContent).toContain('“studio” → alpha');
  expect(server.textContent).toContain('Clients using the current alias');
  expect(JSON.parse(call.mock.calls[3]?.[0].body ?? '')).toEqual({ id: 'alpha', original, source: 'reset' });
  call.mockResolvedValueOnce(read);
  button('Restore defaults').click();

  await flush();

  expect(JSON.parse(call.mock.calls[4]?.[0].body ?? '')).toEqual({ after: before, before: original, source: 'reset' });
  expect(server.textContent).toContain('Previous settings');
});

it('discards late previews and refuses a preview for a different model', async () => {
  const { button, call, dialog, dispose, tab } = await open();
  const pending = Promise.withResolvers<GuestRequestResult>();

  call.mockResolvedValueOnce(read);
  tab('oMLX server').click();

  await flush();

  getByRole(dialog, 'summary', 'Restore defaults').click();
  call.mockResolvedValueOnce({ body: JSON.stringify({ ...before, id: 'beta' }), status: 200 });
  button('Review reset').click();

  await flush();

  expect(getByRole(dialog, 'alert').textContent).toContain('server or model changed');
  call.mockReturnValueOnce(pending.promise);
  button('Review reset').click();

  await flush();

  dispose();

  pending.resolve(read);

  await flush();

  expect(call).toHaveBeenCalledTimes(3);
});

it('reviews both generation groups and resets the overrides independently of OpenCode', async () => {
  const { button, call, dialog, field, tab } = await open();
  const generation = { context: 8192, max_tokens: 4096, temperature: 0.7 };
  const current = { ...before, active: 'code', generation, nativeContext: 32_768 };

  await typeInto(field('Temperature'), '0.3');
  call.mockResolvedValueOnce({ body: JSON.stringify(current), status: 200 });
  tab('oMLX server').click();

  await flush();

  const server = getByRole(dialog, 'region', 'oMLX server');
  const input = (name: string) => getByLabelText(server, name);

  getByRole(server, 'summary', 'Context and output').click();
  expect(server.textContent).toContain('Native: 32768');
  expect(input('Maximum context').max).toBe('32768');
  expect(input('Output tokens').max).toBe('8192');

  await typeInto(input('Maximum context'), '2048');

  expect(getByRole(dialog, 'alert').textContent).toContain('Output must fit the context');
  expect(button('Review changes')).toHaveProperty('disabled', true);

  await typeInto(input('Output tokens'), '1024');

  getByRole(server, 'summary', 'Generation').click();

  await typeInto(input('Temperature'), '0');
  await typeInto(input('Top K'), '20');

  getByRole(server, 'button', 'Inherit Top K').click();

  await flush();

  expect(input('Top K').value).toBe('');
  button('Review changes').click();

  await flush();

  expect(server.textContent).toContain('8192 → 2048');
  expect(server.textContent).toContain('4096 → 1024');
  expect(server.textContent).toContain('0.7 → 0');
  expect(server.textContent).toContain('clear its selection');
  expect(server.textContent).not.toContain('Unpinning');
  expect(server.textContent).not.toContain('another default model');
  expect(call).toHaveBeenCalledOnce();

  const after = { ...current, generation: { context: 2048, max_tokens: 1024, temperature: 0 } };

  call.mockResolvedValueOnce({ body: JSON.stringify(after), status: 200 });
  button('Apply to server').click();

  await flush();

  expect(JSON.parse(call.mock.calls[1]?.[0].body ?? '')).toEqual({ after, before: current });
  expect(server.textContent).toContain('Previous settings');
  getByRole(server, 'summary', 'Generation').click();
  button('Inherit context and generation').click();

  await flush();

  button('Review changes').click();

  await flush();

  expect(server.textContent).toContain('2048 → Inherit');
  expect(server.textContent).toContain('0 → Inherit');
  button('Cancel').click();

  await flush();

  button('Discard changes').click();

  await flush();

  expect(input('Temperature').value).toBe('0');
  tab('OpenCode').click();

  await flush();

  expect(field('Temperature').value).toBe('0.3');
});

it('preserves unsupported server overrides while keeping unrelated settings available', async () => {
  const { button, call, dialog, field, tab } = await open();

  call.mockResolvedValueOnce({ body: JSON.stringify({ ...before, generation: null }), status: 200 });
  tab('oMLX server').click();

  await flush();

  expect(dialog.textContent).toContain('outside the supported ranges');
  expect(queryAllByRole(dialog, 'summary', 'Context and output')).toHaveLength(0);
  await typeInto(field('API alias'), 'example');
  expect(button('Review changes')).toHaveProperty('disabled', false);
});

it('hides and restores a server model through the gear while keeping the OpenCode draft', async () => {
  const { button, call, dialog, field, root, snapshot, tab } = await open();

  const toggle = () => getByRole(dialog, 'switch', 'Show in oMLX');
  const hidden = { ...before, hidden: true };
  const reply = { body: JSON.stringify(hidden), status: 200 };

  await typeInto(field('Temperature'), '0.3');
  call.mockResolvedValueOnce(read);
  tab('oMLX server').click();

  await flush();

  toggle().click();

  await flush();

  expect(dialog.textContent).toContain('Visible → Hidden');
  expect(dialog.textContent).toContain('does not revoke access by ID');
  expect(dialog.textContent).toContain('Models → Hidden');
  button('Cancel').click();

  await flush();

  expect(toggle().getAttribute('aria-checked')).toBe('true');
  expect(call).toHaveBeenCalledOnce();
  toggle().click();

  await flush();

  const visible = snapshot.models;

  snapshot.models = visible.map((model) => model.id === 'alpha'
    ? { ...model, actionable: false, chat: false, hidden: 'restorable' }
    : model);

  call.mockResolvedValueOnce(reply);
  button('Hide in oMLX').click();

  await flush();

  expect(JSON.parse(call.mock.calls[1]?.[0].body ?? '')).toEqual({ after: hidden, before });
  expect(dialog.textContent).toContain('Server settings saved and verified.');
  expect(queryAllByRole(dialog, 'button', 'Manage profiles')).toHaveLength(0);
  tab('OpenCode').click();

  await flush();

  expect(dialog.textContent).toContain('To use your saved OpenCode settings again');
  button('Close and keep only the OpenCode draft').click();

  await flush();

  expect(queryAllByRole(root, 'button', 'Configure model alpha')).toHaveLength(0);
  getByRole(root, 'tab', 'Hidden · 1').click();

  await flush();

  expect(getByRole(root, 'button', 'Load alpha')).toHaveProperty('disabled', true);
  call.mockResolvedValueOnce(reply);
  getByRole(root, 'button', 'Configure model alpha').click();

  await flush();

  const recovery = getByRole(root, 'dialog', 'alpha');

  expect(getByRole(recovery, 'tab', 'oMLX server').getAttribute('aria-selected')).toBe('true');
  getByRole(recovery, 'switch', 'Show in oMLX').click();

  await flush();

  expect(recovery.textContent).toContain('Hidden → Visible');
  snapshot.models = visible;
  call.mockResolvedValueOnce(read);
  getByRole(recovery, 'button', 'Show in oMLX').click();

  await flush();

  expect(queryAllByRole(root, 'tab', 'Hidden · 1')).toHaveLength(0);
  expect(getByRole(root, 'button', 'Load alpha')).toHaveProperty('disabled', false);
  getByRole(recovery, 'tab', 'OpenCode').click();

  await flush();

  expect(field('Temperature').value).toBe('0.3');
  expect(call.mock.calls.filter(([request]) => request.method === 'POST')).toHaveLength(4);
});

it('protects the default model and keeps server visibility separate from unsaved fields', async () => {
  const { call, dialog, tab } = await open();

  call.mockResolvedValueOnce({ body: JSON.stringify({ ...before, defaultModel: 'alpha' }), status: 200 });
  tab('oMLX server').click();

  await flush();

  expect(getByRole(dialog, 'switch', 'Show in oMLX')).toHaveProperty('disabled', true);
  expect(dialog.textContent).toContain('Choose a different server default');
});

it('keeps local and server edits separate and confirms the reviewed fields once', async () => {
  const { button, call, dialog, field, state, tab } = await open();

  await typeInto(field('Temperature'), '0.3');
  call.mockResolvedValueOnce(read);
  tab('oMLX server').click();

  await flush();

  expect(call).toHaveBeenCalledWith(expect.objectContaining({
    body: JSON.stringify({ id: 'alpha' }),
    method: 'POST',
    path: '/servers/1/1/policy',
  }));

  expect(dialog.textContent).toContain('These settings affect all clients of Mac.');
  expect(button('Review changes')).toHaveProperty('disabled', true);

  const timeout = 'Idle timeout (seconds)';

  await typeInto(field(timeout), '1.5');
  expect(dialog.textContent).toContain('positive whole number');
  expect(button('Review changes')).toHaveProperty('disabled', true);
  await typeInto(field(timeout), '90');
  await typeInto(field('API alias'), ' vision ');
  expect(getByRole(dialog, 'switch', 'Show in oMLX')).toHaveProperty('disabled', true);
  getByRole(dialog, 'switch', 'Use as the server default').click();

  await flush();

  tab('OpenCode').click();

  await flush();

  expect(field('Temperature').value).toBe('0.3');
  tab('oMLX server').click();

  await flush();

  button('Review changes').click();

  await flush();

  expect(dialog.textContent).toContain('alpha → “vision”');
  expect(dialog.textContent).toContain('beta → alpha');
  expect(dialog.textContent).toContain('another default model');
  expect(dialog.textContent).toContain('Unpinning');
  expect(dialog.textContent).toContain('Server setting → 90 s');
  expect(call).toHaveBeenCalledOnce();
  button('Cancel').click();

  await flush();

  button('Review changes').click();

  await flush();

  const after = { ...before, alias: 'vision', defaultModel: 'alpha', ttl: 90 };
  const pending = Promise.withResolvers<GuestRequestResult>();
  const apply = button('Apply to server');

  call.mockReturnValueOnce(pending.promise);
  apply.click();
  apply.click();

  await flush();

  expect(call).toHaveBeenCalledTimes(2);
  expect(JSON.parse(call.mock.calls[1]?.[0].body ?? '')).toEqual({ after, before });
  expect(dialog.dispatchEvent(new Event('cancel', { cancelable: true }))).toBe(false);
  tab('OpenCode').click();
  state.locale('es');

  await flush();

  expect(dialog.textContent).toContain(spanish.policy.saving);
  pending.resolve({ body: JSON.stringify(after), status: 200 });

  await flush();

  expect(dialog.textContent).toContain(spanish.policy.saved);
  state.locale('en');

  await flush();

  expect(dialog.textContent).toContain('Server settings saved and verified.');
  expect(dialog.textContent).toContain('Previous settings');
  expect(dialog.textContent).toContain('beta → alpha');
  expect(field('API alias').value).toBe('vision');
  expect(button('Review changes')).toHaveProperty('disabled', true);
});

it('recovers from permission failures, disables pinned timeouts and reconciles an uncertain change', async () => {
  const { button, call, dialog, field, tab } = await open();

  call.mockResolvedValueOnce({ body: JSON.stringify({ error: 'forbidden' }), status: 502 });
  tab('oMLX server').click();

  await flush();

  expect(getByRole(dialog, 'alert').textContent).toContain('does not grant access');
  call.mockResolvedValueOnce({ body: JSON.stringify({ ...before, id: 'beta' }), status: 200 });
  button('Refresh').click();

  await flush();

  expect(getByRole(dialog, 'alert').textContent).toContain('model changed');

  const current = { ...before, alias: 'vision', defaultModel: 'alpha', ttl: 30 };

  call.mockResolvedValueOnce({ body: JSON.stringify(current), status: 200 });
  button('Refresh').click();

  await flush();

  getByRole(dialog, 'switch', 'Pin in memory').click();

  await flush();

  expect(field('Idle timeout (seconds)').disabled).toBe(true);
  button('Discard changes').click();

  await flush();

  expect(field('Idle timeout (seconds)').disabled).toBe(false);
  await typeInto(field('API alias'), '');
  await typeInto(field('Idle timeout (seconds)'), '');
  getByRole(dialog, 'switch', 'Use as the server default').click();

  await flush();

  button('Review changes').click();

  await flush();

  expect(dialog.textContent).toContain('alpha → None');
  expect(dialog.textContent).toContain('30 s → Server setting');
  call.mockResolvedValueOnce({ body: JSON.stringify({ error: 'unknown' }), status: 502 });
  button('Apply to server').click();

  await flush();

  expect(getByRole(dialog, 'alert').textContent).toContain('Outcome unknown');
  expect(queryAllByRole(dialog, 'button', 'Apply to server')).toHaveLength(0);
  call.mockResolvedValueOnce(read);
  button('Refresh').click();

  await flush();

  expect(button('Review changes')).toHaveProperty('disabled', true);
  expect(call).toHaveBeenCalledTimes(5);
});

it('allows inspection during inference but waits for idle before confirmation', async () => {
  const { button, call, dialog, tab } = await open(1);

  call.mockResolvedValueOnce(read);
  tab('oMLX server').click();

  await flush();

  getByRole(dialog, 'switch', 'Pin in memory').click();

  await flush();

  expect(dialog.textContent).toContain('Wait for the server');
  expect(button('Review changes')).toHaveProperty('disabled', true);
  expect(call).toHaveBeenCalledOnce();
});

it('prevents an edit racing a server refresh and drops a late write after disposal', async () => {
  const { button, call, dialog, dispose, root, tab } = await open();
  const current = { ...before, defaultModel: null };
  const response = { body: JSON.stringify(current), status: 200 };

  call.mockResolvedValueOnce(response);
  tab('oMLX server').click();

  await flush();

  getByRole(dialog, 'switch', 'Pin in memory').click();

  await flush();

  button('Review changes').click();

  await flush();

  expect(dialog.textContent).toContain('No → Yes');
  getByRole(root, 'button', 'Refresh').click();
  button('Apply to server').click();

  await flush();

  expect(call.mock.calls.filter(([input]) => input.path.endsWith('/policy'))).toHaveLength(1);
  call.mockResolvedValueOnce(response);
  button('Refresh').click();

  await flush();

  getByRole(dialog, 'switch', 'Use as the server default').click();

  await flush();

  button('Review changes').click();

  await flush();

  expect(dialog.textContent).toContain('None → alpha');

  const pending = Promise.withResolvers<GuestRequestResult>();

  call.mockReturnValueOnce(pending.promise);
  button('Apply to server').click();

  await flush();

  dispose();

  pending.resolve({ body: JSON.stringify({ ...current, defaultModel: 'alpha' }), status: 200 });

  await flush();

  expect(queryAllByRole(root, 'dialog')).toHaveLength(0);
});

it('drops late server reads when the dialog closes', async () => {
  const { button, call, root, tab } = await open();
  const pending = Promise.withResolvers<GuestRequestResult>();

  call.mockReturnValueOnce(pending.promise);
  tab('oMLX server').click();

  await flush();

  button('Close and keep only the OpenCode draft').click();

  await flush();

  pending.resolve(read);

  await flush();

  expect(queryAllByRole(root, 'dialog')).toHaveLength(0);
});

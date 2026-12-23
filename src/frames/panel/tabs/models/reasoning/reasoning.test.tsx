import { expect, it, vi } from 'vite-plus/test';

import { setup } from 'frames/testing/frame/frame.tsx';
import { chooseOption, flush, getByLabelText, getByRole, queryAllByRole, typeInto } from 'frames/testing/testing.ts';
import spanish from 'openchamber/i18n/locales/es.json' with { type: 'json' };

import type { Policy } from 'omlx/policy/policy.types.ts';

const model = { alias: null, defaultModel: null, id: 'alpha', loaded: false, pinned: false, ttl: null };

async function open(before: Policy) {
  const view = setup();

  await flush();

  getByRole(view.root, 'button', 'Configure model alpha').click();

  await flush();

  const call = vi.spyOn(view.host, 'serviceRequest');
  const dialog = getByRole(view.root, 'dialog', 'alpha');
  const button = (name: string) => getByRole(dialog, 'button', name);

  call.mockResolvedValueOnce({ body: JSON.stringify(before), status: 200 });
  getByRole(dialog, 'tab', 'oMLX server').click();

  await flush();

  const server = getByRole(dialog, 'region', 'oMLX server');
  const input = (name: string) => getByLabelText(server, name);

  return { ...view, button, call, dialog, input, server };
}

it('reviews both groups, keeps edits made before a flush and applies the reviewed changes once', async () => {
  const before = { ...model, active: 'code', canPreserve: true, reasoning: { tools: 4096 }, thinkingDefault: false } as const;
  const { button, call, dialog, input, server, state } = await open(before);

  getByRole(server, 'summary', 'Tools').click();
  getByRole(server, 'summary', 'Reasoning').click();
  expect(server.textContent).toContain('Template default: No');
  expect(queryAllByRole(server, 'textbox', 'Reasoning budget (tokens)')).toHaveLength(0);

  const tools = input('Tokens per tool result');

  tools.value = '2048';
  tools.dispatchEvent(new Event('input', { bubbles: true }));
  getByRole(server, 'switch', 'Limit reasoning').click();

  await flush();

  expect(tools.value).toBe('2048');
  expect(getByRole(dialog, 'alert').textContent).toContain('enter a budget');
  expect(button('Review changes')).toHaveProperty('disabled', true);

  await typeInto(input('Reasoning budget (tokens)'), '1024');
  await chooseOption(server, 'Enable reasoning', 'Yes');
  await chooseOption(server, 'Keep reasoning in history', 'Yes');
  await chooseOption(server, 'Cache reasoning output', 'No');

  button('Review changes').click();

  await flush();

  expect(server.textContent).toContain('4096 → 2048');
  expect(server.textContent).toContain('Automatic → No');
  expect(server.textContent).toContain('Inherit → 1024');
  expect(server.textContent).toContain('clear its selection');
  expect(call).toHaveBeenCalledOnce();
  state.locale('es');

  await flush();

  expect(server.textContent).toContain(spanish.reasoning.impact);
  expect(server.textContent).toContain(`${spanish.reasoning.auto} → ${spanish.policy.on}`);
  state.locale('en');

  await flush();

  const reasoning = { budget: 1024, cache: false, enabled: true, history: true, limited: true, tools: 2048 };
  const after = { ...before, reasoning };

  call.mockResolvedValueOnce({ body: JSON.stringify(after), status: 200 });

  const confirm = button('Apply to server');

  confirm.click();
  confirm.click();

  await flush();

  expect(call).toHaveBeenCalledTimes(2);
  expect(JSON.parse(call.mock.calls[1]?.[0].body ?? '')).toEqual({ after, before });
  expect(server.textContent).toContain('Previous settings');
  expect(server.textContent).toContain('4096 → 2048');
});

it('clears the active budget on disabling reasoning and supports returning to automatic mode', async () => {
  const reasoning = { budget: 1024, enabled: true, limited: true } as const;
  const { button, input, server } = await open({ ...model, reasoning, thinkingDefault: true });

  getByRole(server, 'summary', 'Reasoning').click();
  expect(queryAllByRole(server, 'button', 'Keep reasoning in history')).toHaveLength(0);

  await chooseOption(server, 'Enable reasoning', 'No');

  expect(queryAllByRole(server, 'switch', 'Limit reasoning')).toHaveLength(0);
  button('Review changes').click();

  await flush();

  expect(server.textContent).toContain('1024 → Inherit');
  expect(server.textContent).toContain('Yes → No');
  button('Cancel').click();

  await flush();

  getByRole(server, 'summary', 'Reasoning').click();

  await chooseOption(server, 'Enable reasoning', 'Automatic');

  getByRole(server, 'switch', 'Limit reasoning').click();

  await flush();

  expect(input('Reasoning budget (tokens)').value).toBe('');
  getByRole(server, 'switch', 'Limit reasoning').click();

  await flush();

  expect(button('Review changes')).toHaveProperty('disabled', false);
});

it('keeps tool limits available on a model with no detected reasoning switch', async () => {
  const { button, input, server } = await open(model);

  expect(server.textContent).toContain('could not confirm a reasoning switch');
  expect(queryAllByRole(server, 'button', 'Enable reasoning')).toHaveLength(0);
  getByRole(server, 'summary', 'Tools').click();

  await typeInto(input('Tokens per tool result'), '0');

  expect(button('Review changes')).toHaveProperty('disabled', true);

  await typeInto(input('Tokens per tool result'), '512');

  expect(button('Review changes')).toHaveProperty('disabled', false);
  button('Inherit Tokens per tool result').click();

  await flush();

  expect(button('Review changes')).toHaveProperty('disabled', true);
});

it('leaves unsupported overrides untouched', async () => {
  const { server } = await open({ ...model, reasoning: null });

  expect(server.textContent).toContain('outside the supported ranges');
  expect(queryAllByRole(server, 'summary', 'Tools')).toHaveLength(0);
});

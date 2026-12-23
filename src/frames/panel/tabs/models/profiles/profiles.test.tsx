import { expect, it, vi } from 'vite-plus/test';

import { setup } from 'frames/testing/frame/frame.tsx';
import { flush, getByLabelText, getByRole, queryAllByRole, typeInto } from 'frames/testing/testing.ts';

const revision = 'a'.repeat(64);
const template = { label: 'Code', name: 'code', restricted: false, settings: { temperature: 0 }, source: null, updated: '1' };
const linked = { ...template, label: 'Local', name: 'local', settings: { temperature: 0.6 }, source: 'code' };
const library = {
  profile: [linked],
  restricted: false,
  revision,
  sampling: { max_tokens: 8192, temperature: 0.6 },
  template: [template],
};
const model = { active: 'local', alias: null, defaultModel: null, id: 'alpha', loaded: false, pinned: false, ttl: null };
const response = { ...model, library };

async function open(data = response) {
  const view = setup();

  await flush();

  const call = vi.spyOn(view.host, 'serviceRequest');

  getByRole(view.root, 'button', 'Configure model alpha').click();

  await flush();

  const dialog = getByRole(view.root, 'dialog', 'alpha');
  const button = (name: string) => getByRole(dialog, 'button', name);
  const click = async (name: string) => {
    button(name).click();

    await flush();
  };

  call.mockResolvedValueOnce({ body: JSON.stringify(model), status: 200 });
  getByRole(dialog, 'tab', 'oMLX server').click();

  await flush();

  expect(dialog.textContent).toContain('Active profilelocal');
  call.mockResolvedValueOnce({ body: JSON.stringify(data), status: 200 });
  await click('Manage profiles');
  expect(JSON.parse(call.mock.calls[1]?.[0].body ?? '')).toEqual({ id: 'alpha', profiles: true });
  expect(dialog.textContent).toContain('Profiles for alpha');
  expect(dialog.textContent).toContain('Shared templates on Mac');

  return { ...view, button, call, click, dialog };
}

it('requires an independent duplicate and a new review before replacing a customized linked profile', async () => {
  const { call, click, dialog, field } = await open();

  await click('Compare: Code (code) · Server template');

  expect(dialog.textContent).toContain('8192 → Inherit');
  expect(dialog.textContent).toContain('0.6 → 0');
  expect(dialog.textContent).toContain('overwrite changes in local');
  expect(queryAllByRole(dialog, 'button', 'Apply to model')).toHaveLength(0);

  await click('Duplicate linked profile');

  expect(field('Display name').value).toBe('Local');

  await typeInto(field('Identifier'), 'backup');
  await click('Review changes');

  expect(call).toHaveBeenCalledTimes(2);

  const backup = { ...linked, name: 'backup', source: null };
  const saved = { ...response, library: { ...library, profile: [linked, backup], revision: 'b'.repeat(64) } };

  call.mockResolvedValueOnce({ body: JSON.stringify(saved), status: 200 });
  await click('Create');

  expect(JSON.parse(call.mock.calls[2]?.[0].body ?? '')).toEqual({
    edit: { action: 'create', label: 'Local', name: 'backup', revision, scope: 'profile', settings: linked.settings },
    id: 'alpha',
  });

  expect(dialog.textContent).toContain('Changes saved and verified');
  await click('Compare: Code (code) · Server template');
  await click('Cancel');
  await click('Compare: Code (code) · Server template');

  const applied = { ...saved, library: { ...saved.library, sampling: template.settings } };

  call.mockResolvedValueOnce({ body: JSON.stringify(applied), status: 200 });
  await click('Apply to model');

  expect(JSON.parse(call.mock.calls[3]?.[0].body ?? '')).toEqual({
    edit: { action: 'apply', name: 'code', revision: saved.library.revision, scope: 'template' },
    id: 'alpha',
  });

  call.mockResolvedValueOnce({ body: JSON.stringify(model), status: 200 });
  await click('Back to server settings');
  expect(field('API alias').value).toBe('');
});

it('edits, duplicates and removes named entries without applying them implicitly', async () => {
  const { button, call, click, dialog, field } = await open();

  await click('New profile');

  expect(button('Review changes')).toHaveProperty('disabled', true);

  await typeInto(field('Display name'), 'Invalid');
  await typeInto(field('Identifier'), 'local');

  expect(dialog.textContent).toContain('unique identifier');

  await click('Cancel');
  await click('New template');
  await click('Cancel');
  await click('Duplicate: Code (code) · Server template');
  await click('Cancel');
  await click('Edit: Code (code) · Server template');

  expect(field('Identifier').disabled).toBe(true);

  await typeInto(field('Display name'), 'Fast');

  const region = getByRole(dialog, 'region', 'oMLX server');

  await typeInto(getByLabelText(region, 'Temperature'), '');
  await typeInto(getByLabelText(region, 'Output tokens'), '512');
  await click('Review changes');

  expect(dialog.textContent).toContain('0 → Inherit');
  expect(dialog.textContent).toContain('Inherit → 512');
  expect(dialog.textContent).toContain('Saving does not apply');

  await click('Cancel');
  await click('Review changes');

  const updated = { ...template, label: 'Fast', settings: { max_tokens: 512 } };

  const saved = { ...response, library: { ...library, template: [updated] } };

  call.mockResolvedValueOnce({ body: JSON.stringify(saved), status: 200 });
  await click('Update');

  expect(JSON.parse(call.mock.calls[2]?.[0].body ?? '')).toMatchObject({
    edit: { action: 'update', label: 'Fast', name: 'code', scope: 'template', settings: updated.settings },
  });

  await click('Delete: Fast (code) · Server template');

  expect(dialog.textContent).toContain('all models');

  await click('Cancel');
  await click('Delete: Local (local) · Model profile');

  expect(dialog.textContent).toContain('keeps the current settings');

  call.mockResolvedValueOnce({ body: JSON.stringify({ ...response, library: { ...library, profile: [] } }), status: 200 });

  await click('Delete');

  expect(dialog.textContent).toContain('Nothing saved yet.');
  expect(call).toHaveBeenCalledTimes(4);
});

it('blocks advanced snapshots and lets users inspect differences without applying', async () => {
  const data = { ...library, profile: [linked, { ...linked, name: 'extra', restricted: true }], restricted: true };
  const { call, click, dialog } = await open({ ...response, library: data });

  expect(dialog.textContent).toContain('Read-only here');

  await click('Compare: Local (local) · Model profile');

  expect(dialog.textContent).toContain('Read-only here');
  expect(queryAllByRole(dialog, 'button', 'Apply to model')).toHaveLength(0);

  await click('Cancel');
  await click('Edit: Local (local) · Model profile');
  await click('Review changes');

  expect(dialog.textContent).toContain('No changes to generation values.');
  expect(call).toHaveBeenCalledTimes(2);
});

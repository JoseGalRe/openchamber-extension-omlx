import { expect, it } from 'vite-plus/test';

import { profileFields, profiles, profileWrite, projectSettings, templates } from './profiles.ts';

import type { ProfileEdit } from 'omlx/profiles/profiles.types.ts';

const edit: ProfileEdit = {
  action: 'create',
  label: 'Code',
  name: 'code',
  revision: 'a'.repeat(64),
  scope: 'profile',
  settings: { temperature: 0 },
};

it('selects fixed routes for each scope and never accepts a path as a name', () => {
  expect(profileWrite('..', edit)).toBeNull();
  expect(profileWrite('alpha', { ...edit, name: '../code' })).toBeNull();
  expect(profileWrite('alpha', edit)).toMatchObject({ method: 'POST', path: '/admin/api/models/alpha/profiles' });

  expect(profileWrite('alpha', { ...edit, action: 'update', scope: 'template' })).toEqual({
    body: JSON.stringify({ display_name: 'Code', settings: { temperature: 0 } }),
    method: 'PUT',
    path: '/admin/api/profile-templates/code',
  });

  const target = { name: 'code', revision: edit.revision, scope: 'template' } as const;

  expect(profileWrite('alpha', { ...target, action: 'delete' })).toEqual({
    method: 'DELETE',
    path: '/admin/api/profile-templates/code',
  });

  expect(profileWrite('alpha', { ...target, action: 'apply' })).toEqual({
    method: 'POST',
    path: '/admin/api/models/alpha/profile-templates/code/apply',
  });
});

it('drops private fields, flags advanced settings and rejects ambiguous rows', () => {
  const settings = { model_path: '/private/path', temperature: 0 };
  const row = { display_name: 'Code', name: 'code', settings, updated_at: 'now' };
  const endpoint = profiles('alpha');
  const result = endpoint.schema.parse({ profiles: [row] });

  expect(endpoint.path).toBe('/admin/api/models/alpha/profiles');

  expect(result).toEqual([{
    label: 'Code',
    name: 'code',
    restricted: true,
    settings: { temperature: 0 },
    source: null,
    updated: 'now',
  }]);

  expect(endpoint.schema.safeParse({ profiles: [row, row] }).success).toBe(false);
  expect(templates.schema.parse({ templates: [row] })).toEqual(result);

  const linked = { ...row, description: 'Private notes', settings: { temperature: 0 }, source_template: 'original' };
  const projected = endpoint.schema.parse({ profiles: [linked] });

  expect(projected).toMatchObject([{ restricted: true, source: 'original' }]);
  expect(JSON.stringify(projected)).not.toContain('Private notes');
  expect(projectSettings({ ...settings, force_sampling: false, top_p: null }, true).restricted).toBe(false);
  expect(projectSettings({ chat_template_kwargs: { hidden: true } }, true).restricted).toBe(true);
  expect(projectSettings({ temperature: -1 }, true)).toEqual({ restricted: true, settings: {} });
  expect(profileFields.schema.parse({ universal: ['temperature'] })).toBe(false);
});

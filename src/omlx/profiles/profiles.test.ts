import { expect, it } from 'vite-plus/test';

import { canEdit, isVerified, profileEdit, protectedCopy } from './profiles.ts';

import type { ProfileEdit } from './profiles.types.ts';

const revision = 'a'.repeat(64);
const template = { label: 'Code', name: 'code', restricted: false, settings: { temperature: 0 }, source: null, updated: '1' };
const linked = { ...template, name: 'copy', settings: { temperature: 0.5 }, source: 'code' };
const library = { profile: [linked], restricted: false, revision, sampling: {}, template: [template] };
const apply: ProfileEdit = { action: 'apply', name: 'code', revision, scope: 'template' };

it('protects a customized linked copy until an independent copy has the same generation values', () => {
  expect(protectedCopy([linked], template)).toEqual(linked);
  expect(protectedCopy([{ ...template, source: 'code' }], template)).toBeUndefined();
  expect(canEdit(library, apply)).toBe(false);
  expect(canEdit(library, { ...apply, revision: 'stale' })).toBe(false);
  expect(canEdit(library, { ...apply, name: 'missing' })).toBe(false);
  expect(canEdit(library, { ...apply, action: 'delete' })).toBe(true);

  const backup = { ...linked, name: 'backup', source: null };
  const safe = { ...library, profile: [linked, backup] };

  expect(canEdit(safe, apply)).toBe(true);
  expect(canEdit({ ...safe, restricted: true }, apply)).toBe(false);
  expect(protectedCopy([{ ...linked, restricted: true }, backup], template)).toBeDefined();
  expect(canEdit({ ...library, template: [{ ...template, restricted: true }] }, apply)).toBe(false);
});

it('accepts only scoped generation fields and verifies activation and residency independently', () => {
  const create = { ...apply, action: 'create', label: 'Code', settings: { temperature: 0 } } as const;

  expect(canEdit(library, create)).toBe(false);
  expect(canEdit(library, { ...create, name: 'new' })).toBe(true);
  expect(profileEdit.safeParse({ ...create, name: '../other' }).success).toBe(false);
  expect(profileEdit.safeParse({ ...create, settings: { trust_remote_code: true } }).success).toBe(false);
  expect(profileEdit.safeParse({ ...create, settings: { temperature: -1 } }).success).toBe(false);

  const before = { alias: null, defaultModel: null, id: 'alpha', library, loaded: true, pinned: false, ttl: null };
  const copy = { ...linked, settings: template.settings };
  const after = { ...before, active: 'copy', library: { ...library, profile: [copy], sampling: template.settings } };

  expect(isVerified(before, after, apply)).toBe(true);
  expect(isVerified(before, { ...after, loaded: false }, apply)).toBe(false);
  expect(isVerified(before, { ...after, library: { ...after.library, sampling: {} } }, apply)).toBe(false);
  expect(isVerified(before, after, create)).toBe(true);
  expect(isVerified(before, after, { ...apply, action: 'delete' })).toBe(false);
  expect(isVerified(after, after, { ...apply, name: 'copy', scope: 'profile' })).toBe(true);

  expect(isVerified(after, { ...after, library: { ...library, profile: [] } }, {
    ...apply,
    action: 'delete',
    name: 'copy',
    scope: 'profile',
  })).toBe(false);
});

import * as z from 'zod/mini';

import { numeric } from '../generation/generation.ts';

import type { Policy } from '../policy/policy.types.ts';
import type { Generation, Library, Preset, ProfileEdit, Sampling } from './profiles.types.ts';

export const PARAMETERS = [
  'temperature',
  'max_tokens',
  'top_p',
  'top_k',
  'min_p',
  'repetition_penalty',
  'presence_penalty',
] as const;

const fields = z.strictObject({
  max_tokens: numeric('max_tokens'),
  min_p: numeric('min_p'),
  presence_penalty: numeric('presence_penalty'),
  repetition_penalty: numeric('repetition_penalty'),
  temperature: numeric('temperature'),
  top_k: numeric('top_k'),
  top_p: numeric('top_p'),
});

export const sampling: z.ZodMiniType<Sampling> = fields;
export const generation: z.ZodMiniType<Generation> = z.extend(fields, { context: numeric('context') });

export const profileName: z.ZodMiniString = z.string().check(z.regex(/^[a-z0-9][a-z0-9_-]{0,31}$/));

const label = z.string().check(z.minLength(1), z.maxLength(256));
const revision = z.string().check(z.regex(/^[a-f0-9]{64}$/));

const preset = z.strictObject({
  label,
  name: profileName,
  restricted: z.boolean(),
  settings: sampling,
  source: z.nullable(profileName),
  updated: z.string().check(z.maxLength(64)),
});

export const library: z.ZodMiniType<Library> = z.strictObject({
  profile: z.array(preset).check(z.maxLength(1000)),
  restricted: z.boolean(),
  revision,
  sampling,
  template: z.array(preset).check(z.maxLength(1000)),
});

const target = { name: profileName, revision, scope: z.enum(['profile', 'template']) };

export const profileEdit: z.ZodMiniType<ProfileEdit> = z.union([
  z.strictObject({ ...target, action: z.enum(['apply', 'delete']) }),
  z.strictObject({ ...target, action: z.enum(['create', 'update']), label, settings: sampling }),
]);

/**
 * Compare overrides without relying on object key order or truthiness of zero.
 *
 * @param left First set of generation overrides.
 * @param right Second set of generation overrides.
 *
 * @returns Whether the same fields and values are present.
 */
export function isSameSampling(left: Sampling, right: Sampling): boolean {
  return PARAMETERS.every((key) => left[key] === right[key]);
}

/**
 * Find a linked copy that would be overwritten without a separate backup.
 *
 * @param entries Model profiles.
 * @param template Selected shared template.
 *
 * @returns The copy that must be duplicated first, if any.
 */
export function protectedCopy(entries: Preset[], template: Preset): Preset | undefined {
  function hasBackup(item: Preset) {
    return entries.some((copy) => !copy.source && !copy.restricted && copy.label === item.label
      && isSameSampling(copy.settings, item.settings));
  }

  return entries.find((item) => item.source === template.name && (item.restricted
    || ((item.label !== template.label || !isSameSampling(item.settings, template.settings)) && !hasBackup(item))));
}

/**
 * Check the selected entry against the latest server library.
 *
 * @param data Library read for this operation.
 * @param edit Proposed operation.
 *
 * @returns Whether the operation is safe to send.
 */
export function canEdit(data: Library, edit: ProfileEdit): boolean {
  const item = data[edit.scope].find((entry) => entry.name === edit.name);

  if (data.revision !== edit.revision) {
    return false;
  }

  if (edit.action === 'create') {
    return !item;
  }

  if (!item || item.restricted) {
    return false;
  }

  return edit.action !== 'apply' || (!data.restricted && (edit.scope === 'profile' || !protectedCopy(data.profile, item)));
}

/**
 * Check the effect of one write against fresh model settings and both collections.
 *
 * @param before Review state.
 * @param after Server read after the request.
 * @param edit Operation sent to oMLX.
 *
 * @returns Whether the intended change and expected residency were observed.
 */
export function isVerified(before: Policy, after: Policy, edit: ProfileEdit): boolean {
  if (!before.library || !after.library || before.loaded !== after.loaded) {
    return false;
  }

  const item = after.library[edit.scope].find((entry) => entry.name === edit.name);

  if (edit.action === 'delete') {
    return !item && (edit.scope === 'template' || after.active !== edit.name);
  }

  if (edit.action !== 'apply') {
    return item?.label === edit.label && isSameSampling(item.settings, edit.settings);
  }

  const expected = before.library[edit.scope].find((entry) => entry.name === edit.name);
  const active = after.library.profile.find((entry) => entry.name === after.active);

  return Boolean(active && expected && !after.library.restricted
    && (edit.scope === 'profile' ? active.name : active.source) === edit.name
    && isSameSampling(active.settings, expected.settings) && isSameSampling(after.library.sampling, expected.settings));
}

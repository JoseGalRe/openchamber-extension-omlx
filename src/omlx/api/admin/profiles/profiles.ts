import * as z from 'zod/mini';

import { modelId } from 'omlx/api/fields/fields.ts';
import { isSimpleId } from 'omlx/chat/chat.ts';
import { PARAMETERS, profileEdit, profileName, sampling } from 'omlx/profiles/profiles.ts';

import type { ProfileWrite } from './profiles.types.ts';
import type { GetEndpoint } from 'omlx/api/api.types.ts';
import type { Preset, ProfileEdit } from 'omlx/profiles/profiles.types.ts';

const defaults = new Set(['force_sampling', 'guided_grammar_enabled', 'thinking_budget_enabled']);
const supported = new Set<string>(PARAMETERS);

// Snapshot apply resets every universal field that is absent from the selected configuration.
const universal = new Set([
  ...defaults,
  ...supported,
  'cache_reasoning_output',
  'chat_template_kwargs',
  'enable_thinking',
  'forced_ct_kwargs',
  'gpu_power_limit_w',
  'guided_grammar',
  'max_context_window',
  'max_tool_result_tokens',
  'preserve_thinking',
  'reasoning_parser',
  'thinking_budget_tokens',
]);

/**
 * Check the server's snapshot contract before permitting an application.
 */
export const profileFields: GetEndpoint<boolean> = {
  path: '/admin/api/profile-fields',
  requiresKey: true,
  schema: z.pipe(
    z.object({ universal: z.array(z.string()) }),
    z.transform((data) => universal.size === new Set(data.universal).size && data.universal.every((key) => universal.has(key))),
  ),
};

/**
 * Keep only bounded numeric settings. Never expose advanced fields, paths or template contents.
 *
 * @param raw Server settings.
 * @param current Whether model-specific fields will survive snapshot application.
 *
 * @returns Supported overrides and whether the representation is incomplete.
 */
export function projectSettings(raw: Record<string, unknown>, current: boolean): Pick<Preset, 'restricted' | 'settings'> {
  const values = Object.entries(raw).filter(([key, value]) => value !== null && value !== ''
    && (!current || universal.has(key)) && (!defaults.has(key) || value !== false));
  const settings = sampling.safeParse(Object.fromEntries(values.filter(([key]) => supported.has(key)))).data;

  return { restricted: !settings || values.some(([key]) => !supported.has(key)), settings: settings ?? {} };
}

const item = z.object({
  description: z.nullish(z.string()),
  display_name: z.string().check(z.minLength(1), z.maxLength(256)),
  expose_as_model: z.optional(z.boolean()),
  name: profileName,
  settings: z.record(z.string(), z.unknown()),
  source_template: z.nullish(profileName),
  updated_at: z.string().check(z.minLength(1), z.maxLength(64)),
});

const entries = z.array(z.pipe(item, z.transform((entry): Preset => {
  const { restricted, settings } = projectSettings(entry.settings, false);

  return {
    label: entry.display_name,
    name: entry.name,
    // Applying a template overwrites its linked copy's description too.
    restricted: restricted || Boolean(entry.expose_as_model || (entry.source_template && entry.description)),
    settings,
    source: entry.source_template ?? null,
    updated: entry.updated_at,
  };
}))).check(z.maxLength(1000), z.refine((items) => new Set(items.map((entry) => entry.name)).size === items.length));

export const templates: GetEndpoint<Preset[]> = {
  path: '/admin/api/profile-templates',
  requiresKey: true,
  schema: z.pipe(z.object({ templates: entries }), z.transform((data) => data.templates)),
};

/**
 * Build a model-specific profile read for an already validated ID.
 *
 * @param id Canonical model identifier.
 *
 * @returns The request and its public response projection.
 */
export function profiles(id: string): GetEndpoint<Preset[]> {
  return {
    path: `/admin/api/models/${encodeURIComponent(id)}/profiles`,
    requiresKey: true,
    schema: z.pipe(z.object({ profiles: entries }), z.transform((data) => data.profiles)),
  };
}

/**
 * Map one validated operation to a fixed administrative endpoint.
 *
 * @param id Canonical model identifier.
 * @param edit Reviewed operation.
 *
 * @returns Request or null for invalid input.
 */
export function profileWrite(id: string, edit: ProfileEdit): null | ProfileWrite {
  if (!modelId.safeParse(id).success || !isSimpleId(id) || !profileEdit.safeParse(edit).success) {
    return null;
  }

  const model = `/admin/api/models/${encodeURIComponent(id)}`;
  const resource = edit.scope === 'profile' ? 'profiles' : 'profile-templates';

  if (edit.action === 'apply') {
    return { method: 'POST', path: `${model}/${resource}/${edit.name}/apply` };
  }

  const path = `${edit.scope === 'profile' ? model : '/admin/api'}/${resource}`;

  if (edit.action === 'delete') {
    return { method: 'DELETE', path: `${path}/${edit.name}` };
  }

  const isCreating = edit.action === 'create';

  return {
    body: JSON.stringify({ display_name: edit.label, name: isCreating ? edit.name : undefined, settings: edit.settings }),
    method: isCreating ? 'POST' : 'PUT',
    path: isCreating ? path : `${path}/${edit.name}`,
  };
}

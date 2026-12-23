import { promisify } from 'node:util';
import { inflate } from 'node:zlib';

import * as z from 'zod/mini';

import { isSamePolicy, isValidGeneration } from 'omlx/policy/policy.ts';
import { canEditReasoning } from 'omlx/reasoning/reasoning.ts';

import { projectOverrides } from '../policy/policy.ts';

import type { PolicyModel } from '../policy/policy.types.ts';
import type { GetEndpoint } from 'omlx/api/api.types.ts';
import type { Result } from 'omlx/client/client.types.ts';
import type { Policy, Source } from 'omlx/policy/policy.types.ts';

const unpack = promisify(inflate);
const value = z.union([z.boolean(), z.number(), z.string().check(z.maxLength(500))]);
const payload = z.record(z.string().check(z.maxLength(60)), value);
const header = /^omlx-recipe:1:([\w-]{1,8192})$/;

/**
 * Read the same recommended sampling values used by the reset route.
 *
 * @param id Validated canonical model ID.
 *
 * @returns Endpoint for the model's generation configuration.
 */
export function recommended(id: string): GetEndpoint<Record<string, unknown>> {
  return {
    path: `/admin/api/models/${encodeURIComponent(id)}/generation_config`,
    requiresKey: true,
    schema: payload,
  };
}

/**
 * Decode a v1 recipe within oMLX's size limits, without executing a server action.
 *
 * @param text Untrusted recipe text.
 *
 * @returns Validated scalar settings or a public error without payload details.
 */
export async function decodeRecipe(text: string): Promise<Result<Record<string, unknown>>> {
  const encoded = header.exec(text.trim())?.[1];

  if (!encoded || encoded.length % 4 === 1) {
    return { error: 'invalid-recipe', value: null };
  }

  try {
    const bytes = await unpack(Buffer.from(encoded, 'base64url'), { maxOutputLength: 16_384 });
    const data = payload.parse(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)));

    if (Object.keys(data).length > 120) {
      return { error: 'invalid-recipe', value: null };
    }

    delete data.benchmark_context;

    return { error: null, value: data };
  } catch {
    return { error: 'invalid-recipe', value: null };
  }
}

/**
 * Check that all affected stored settings can be represented by the model editor.
 *
 * @param item Fresh administrative inventory entry.
 * @param source Requested operation.
 *
 * @returns Whether the current settings can safely be replaced.
 */
export function canReplace(item: PolicyModel, source: Source): boolean {
  const { settings } = item;

  const isSupported = !item.is_hidden && settings?.generation !== null && settings?.reasoning !== null
    && settings?.replacementBlock !== 'all';

  return isSupported && (source !== 'reset' || (!settings?.replacementBlock && Boolean(settings?.is_pinned) === item.pinned
    && (!settings?.is_default || item.is_default) && settings?.ttl_seconds !== 0));
}

/**
 * Reproduce oMLX 0.8.8 snapshot semantics only for settings the editor can restore.
 *
 * @param before Fresh model state.
 * @param raw Decoded recipe or model recommendations.
 * @param action Import a recipe or reset all settings, including any explicitly stored default.
 *
 * @returns Expected state for review and subsequent verification.
 */
export function previewReplacement(
  before: Policy,
  raw: Record<string, unknown>,
  action: 'recipe' | 'reset' | 'reset-default',
): Result<Policy> {
  const values = { ...raw };

  if (action !== 'recipe') {
    // generation_config also reports native capacity. Reset leaves context inherited.
    delete values.max_context_window;
  }

  const overrides = projectOverrides(values);

  if (!overrides || overrides.reasoning === null || (action === 'recipe' && !overrides.generation && !overrides.reasoning)) {
    return { error: 'unsafe-replacement', value: null };
  }

  const after = { ...before, ...overrides };

  if (action !== 'recipe') {
    after.active = undefined;
    after.alias = null;
    // A startup fallback has no stored is_default change to send to the runtime.
    after.defaultModel = action === 'reset-default' ? null : before.defaultModel;
    after.pinned = false;
    after.ttl = null;
  } else if (before.reasoning) {
    // oMLX keeps these three fields unless the recipe explicitly names them.
    const { cache, history, tools } = before.reasoning;

    after.reasoning = { cache, history, tools, ...after.reasoning };
  }

  if (!isValidGeneration(after.generation, before.nativeContext) || !canEditReasoning(before, after.reasoning)
    || !isValidGeneration(before.generation, before.nativeContext) || !canEditReasoning(after, before.reasoning)) {
    return { error: 'unsafe-replacement', value: null };
  }

  return isSamePolicy(before, after) ? { error: 'unchanged', value: null } : { error: null, value: after };
}

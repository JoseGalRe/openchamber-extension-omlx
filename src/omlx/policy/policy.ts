import * as z from 'zod/mini';

import { acceleration, canTune, tuning } from '../acceleration/acceleration.ts';
import { count, modelId } from '../api/fields/fields.ts';
import { contextSize, isSimpleId } from '../chat/chat.ts';
import { generation, library, PARAMETERS, profileEdit, profileName } from '../profiles/profiles.ts';
import { canEditReasoning, isSameReasoning, reasoning } from '../reasoning/reasoning.ts';

import type { Generation } from '../profiles/profiles.types.ts';
import type { Policy, PolicyChange, PolicyRequest } from './policy.types.ts';

export const LIMITS = ['context', 'max_tokens'] as const;
export const SAMPLING: Exclude<keyof Generation, typeof LIMITS[number]>[] = PARAMETERS.filter((key) => key !== 'max_tokens');
export const GENERATION_KEYS: readonly (keyof Generation)[] = [...LIMITS, ...SAMPLING];

const id = modelId.check(z.refine(isSimpleId));

/**
 * Public projection shared by the service and the model editor.
 */
const model = z.strictObject({
  acceleration: z.optional(acceleration),
  active: z.optional(profileName),
  alias: z.nullable(modelId),
  canPreserve: z.optional(z.literal(true)),
  defaultModel: z.nullable(modelId),
  generation: z.nullish(generation),
  hidden: z.optional(z.literal(true)),
  id,
  loaded: z.boolean(),
  nativeContext: z.optional(contextSize),
  pinned: z.boolean(),
  reasoning: z.nullish(reasoning),
  thinkingDefault: z.optional(z.boolean()),
  ttl: z.nullable(count),
});

export const policy: z.ZodMiniType<Policy> = z.extend(model, {
  library: z.optional(library),
});

/**
 * Compare explicit overrides independently of object order and omitted defaults.
 *
 * @param left Previous overrides.
 * @param right Requested overrides.
 *
 * @returns Whether the same generation settings are represented.
 */
export function isSameGeneration(left: Policy['generation'], right: Policy['generation']): boolean {
  return (left === null) === (right === null) && GENERATION_KEYS.every((key) => left?.[key] === right?.[key]);
}

/**
 * Check numeric bounds and cross-field limits before reviewing a change.
 *
 * @param values Explicit model overrides.
 * @param native Native capacity when supplied by the server.
 *
 * @returns Whether both token budgets fit and all overrides are supported.
 */
export function isValidGeneration(values: Policy['generation'], native?: number): boolean {
  return values !== null && generation.safeParse(values ?? {}).success
    && (values?.context ?? 1) <= (native ?? Infinity)
    && (values?.max_tokens ?? 1) <= (values?.context ?? native ?? Infinity);
}

/**
 * Identify edits affecting public visibility or the token limits consumed by OpenCode.
 *
 * @param input Reviewed server request.
 *
 * @returns Whether to refresh the inventory after the write.
 */
export function requiresCatalogRefresh(input: PolicyRequest): boolean {
  return 'after' in input && ('source' in input || input.before.hidden !== input.after.hidden
    || LIMITS.some((key) => input.before.generation?.[key] !== input.after.generation?.[key]));
}

/**
 * Verify the stored values while allowing oMLX to deselect a diverging profile.
 *
 * @param change Reviewed model settings.
 * @param observed Fresh administrative read.
 *
 * @returns Whether the server persisted the requested overrides.
 */
export function isPolicyVerified(change: PolicyChange, observed: Policy): boolean {
  const { after, before } = change;

  const isCleared = !observed.active && (!isSameGeneration(before.generation, after.generation)
    || !isSameReasoning(before.reasoning, after.reasoning));

  return isSamePolicy(isCleared ? { ...after, active: undefined } : after, observed);
}

/**
 * Compare the fields which must remain stable between review, submission and verification.
 *
 * @param left Expected state.
 * @param right Observed state.
 *
 * @returns Whether every reviewed value matches.
 */
export function isSamePolicy(left: Policy, right: Policy): boolean {
  return left.id === right.id && left.hidden === right.hidden && left.loaded === right.loaded
    && hasSameCapabilities(left, right) && isSameGeneration(left.generation, right.generation)
    && isSameReasoning(left.reasoning, right.reasoning)
    && left.alias === right.alias && left.ttl === right.ttl
    && left.pinned === right.pinned && left.defaultModel === right.defaultModel && left.active === right.active;
}

function hasSameCapabilities(left: Policy, right: Policy) {
  return left.nativeContext === right.nativeContext && left.canPreserve === right.canPreserve
    && left.thinkingDefault === right.thinkingDefault;
}

const source = z.union([z.literal('reset'), z.strictObject({ recipe: z.string().check(z.maxLength(9000)) })]);

/**
 * Replacement requests require a separate server-side preview before any write.
 */
export const policyRequest: z.ZodMiniType<PolicyRequest> = z.union([
  z.strictObject({ id, profiles: z.optional(z.literal(true)) }),
  z.strictObject({ id, original: model, source }).check(z.refine((input) => input.id === input.original.id)),
  z.strictObject({ after: model, before: model, source }).check(z.refine((input) => input.after.id === input.before.id)),
  z.strictObject({ edit: profileEdit, id }),
  z.strictObject({ before: model, tuning }).check(z.refine((input) => !input.before.hidden
    && canTune(input.before.acceleration, input.tuning))),
  z.strictObject({ after: model, before: model }).check(z.refine(({ after, before }) => {
    if (!hasSameCapabilities(after, before) || !canEditReasoning(before, after.reasoning)
      || JSON.stringify(after.acceleration) !== JSON.stringify(before.acceleration)) {
      return false;
    }

    // Recovery is the only edit permitted on a hidden model. Visibility changes stand alone.
    if (before.hidden || after.hidden) {
      return before.hidden !== after.hidden && (!after.hidden || before.defaultModel !== before.id)
        && isSamePolicy({ ...before, hidden: after.hidden }, after);
    }

    const replacement = before.defaultModel === before.id ? null : before.id;

    const isAllowed = isSameGeneration(before.generation, after.generation)
      || (before.generation !== null && isValidGeneration(after.generation, before.nativeContext));

    return isAllowed && after.id === before.id && after.loaded === before.loaded && after.active === before.active
      && !isSamePolicy(before, after)
      && (after.defaultModel === before.defaultModel || after.defaultModel === replacement)
      && (after.alias === before.alias || after.alias === null || after.alias === after.alias.trim())
      && (after.ttl === before.ttl || (!after.pinned && after.ttl !== 0));
  })),
]);

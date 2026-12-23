import * as z from 'zod/mini';

import { chatVariants, isSimpleId } from '../chat/chat.ts';

import type { ChatModel } from '../chat/chat.types.ts';
import type { ChatEdit, ChatSettings, NumericField, Parameters } from './generation.types.ts';

/**
 * Editor bounds: minimum, maximum, slider step and translation key.
 */
export const FIELDS = {
  context: [1, 2_147_483_647, 1, 'context'],
  frequency_penalty: [-2, 2, 0.01, 'frequency'],
  max_tokens: [1, 2_147_483_647, 1, 'output'],
  min_p: [0, 1, 0.01, 'min-p'],
  ngram_window: [0, 2_147_483_647, 1, 'window'],
  no_repeat_ngram_size: [0, 2_147_483_647, 1, 'ngram'],
  presence_penalty: [-2, 2, 0.01, 'presence'],
  repetition_context_size: [1, 2_147_483_647, 1, 'history'],
  repetition_penalty: [0, 2, 0.01, 'repeat'],
  seed: [0, 4_294_967_295, 1, 'seed'],
  temperature: [0, 2, 0.01, 'temperature'],
  thinking_budget: [0, 2_147_483_647, 1, 'budget'],
  top_k: [0, 100, 1, 'top-k'],
  top_p: [0, 1, 0.01, 'top-p'],
  xtc_probability: [0, 1, 0.01, 'probability'],
  xtc_threshold: [0, 1, 0.01, 'threshold'],
} as const;

/**
 * Validate an optional numeric override using the editor bounds.
 *
 * @param key Parameter whose range and step determine the validator.
 *
 * @returns A validator that preserves zero and rejects invalid overrides.
 */
export function numeric(key: NumericField): z.ZodMiniType<number | undefined> {
  const [min, max, step] = FIELDS[key];

  return z.optional((step === 1 ? z.int() : z.number()).check(z.gte(min), z.lte(max)));
}

const identifier = z.string().check(z.maxLength(512), z.refine(isSimpleId));

const parameters: z.ZodMiniType<Parameters> = z.strictObject({
  context: numeric('context'),
  frequency_penalty: numeric('frequency_penalty'),
  max_tokens: numeric('max_tokens'),
  min_p: numeric('min_p'),
  ngram_window: numeric('ngram_window'),
  no_repeat_ngram_size: numeric('no_repeat_ngram_size'),
  presence_penalty: numeric('presence_penalty'),
  reasoning_effort: z.optional(identifier),
  repetition_context_size: numeric('repetition_context_size'),
  repetition_penalty: numeric('repetition_penalty'),
  seed: numeric('seed'),
  stop: z.optional(z.array(z.string().check(z.minLength(1), z.maxLength(128), z.regex(/^[^\r\n]+$/)))
    .check(z.minLength(1), z.maxLength(4))),
  temperature: numeric('temperature'),
  thinking_budget: numeric('thinking_budget'),
  top_k: numeric('top_k'),
  top_p: numeric('top_p'),
  xtc_probability: numeric('xtc_probability'),
  xtc_threshold: numeric('xtc_threshold'),
});

const fields = {
  id: identifier,
  parameters,
  revision: z.int().check(z.nonnegative()),
  visible: z.boolean(),
};

export const chatEdit: z.ZodMiniType<ChatEdit> = z.strictObject(fields);
export const chatSettings: z.ZodMiniType<ChatSettings> = z.strictObject({ ...fields, tools: z.boolean() });

/**
 * Decode bounded, service-owned settings without exposing arbitrary request fields.
 *
 * @param text Stored SQLite JSON.
 *
 * @returns Validated settings by model ID.
 */
export function readSettings(text: unknown): Map<string, ChatSettings> {
  const entries = z.array(chatSettings).check(z.maxLength(5000)).parse(JSON.parse(z.string().parse(text)));

  return new Map(entries.map((entry) => [entry.id, entry]));
}

/**
 * Resolve the token budget available to OpenCode without expanding the advertised window.
 *
 * @param model Current catalog entry.
 * @param requested Optional local context size.
 *
 * @returns Effective context in tokens.
 */
export function contextLimit(model: ChatModel, requested?: number): number {
  const ceiling = model.context ?? 8192;

  return Math.min(ceiling, requested ?? ceiling);
}

/**
 * Budget a quarter of the effective context for responses unless the user overrides it.
 *
 * @param context Local window in tokens.
 *
 * @returns Output budget advertised to OpenCode when the output field is empty.
 */
export function defaultOutput(context: number): number {
  return Math.min(4096, Math.ceil(context / 4));
}

/**
 * Check model-dependent limits again after catalog changes.
 *
 * @param model Current eligible catalog entry.
 * @param values Validated overrides.
 *
 * @returns Whether this model can still use these settings.
 */
export function isCompatible(model: ChatModel, values: Parameters): boolean {
  const context = contextLimit(model, values.context);
  const variants = chatVariants(model.reasoningLevels);

  return (values.context ?? 1) <= context
    && (values.max_tokens ?? 1) <= context
    && (values.repetition_context_size ?? 1) <= context
    && (values.thinking_budget === undefined || (variants.length > 0 && values.thinking_budget <= context))
    && (!values.reasoning_effort || variants.some((variant) => variant.id === values.reasoning_effort));
}

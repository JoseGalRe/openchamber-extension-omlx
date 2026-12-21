import * as z from 'zod/mini';

import type { ChatModel, Variant } from './chat.types.ts';

export const CHAT_ADAPTER = '@opencode/ai/providers/openai-compatible';

export const reasoningLevels: z.ZodMiniType<string[]> = z.array(
  z.string().check(z.maxLength(32), z.refine(isSimpleId)),
).check(z.maxLength(32));

/**
 * Converts advertised reasoning levels to OpenCode variants.
 *
 * @param levels Reasoning levels reported by oMLX.
 *
 * @returns Available modes in selector order.
 */
export function chatVariants(levels: readonly string[] = []): Variant[] {
  const choices = new Set(levels);

  choices.delete('auto');

  if (choices.size === 0) {
    return [];
  }

  // Match oMLX Web: Auto leaves the template alone. Only models with an Off
  // switch need thinking explicitly enabled when selecting a named effort.
  const hasOff = choices.delete('off');
  const ids = hasOff ? ['off', 'auto', ...choices] : ['auto', ...choices];

  return ids.map((id) => {
    if (id === 'auto') {
      return { id };
    }

    if (id === 'off' || id === 'on') {
      return { body: { chat_template_kwargs: { enable_thinking: id === 'on' } }, id };
    }

    return {
      body: {
        reasoning_effort: id,
        ...(hasOff && { chat_template_kwargs: { enable_thinking: true } }),
      },
      id,
    };
  });
}

/**
 * Reserves a separate namespace for automatic providers.
 *
 * @param id Persistent server ID.
 *
 * @returns The automatic provider ID.
 */
export function pluginProviderId(id: number): string {
  return id === 1 ? 'openchamber-omlx' : `openchamber-omlx-${id}`;
}

/**
 * Checks whether an identifier is safe in paths and provider maps.
 *
 * @param id Candidate model or reasoning level identifier.
 *
 * @returns Whether the identifier can be used.
 */
export function isSimpleId(id: string): boolean {
  return /^[\w-][\w.-]*$/.test(id) && !['__proto__', 'constructor', 'prototype'].includes(id);
}

export const contextSize: z.ZodMiniType<number> = z.int().check(z.positive());

export const chatModels: z.ZodMiniType<ChatModel[]> = z.array(z.strictObject({
  context: z.optional(contextSize),
  id: z.string().check(z.maxLength(512), z.refine(isSimpleId)),
  images: z.optional(z.boolean()),
  reasoningLevels: z.optional(reasoningLevels),
})).check(z.maxLength(5000));

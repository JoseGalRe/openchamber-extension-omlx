import * as z from 'zod/mini';

import { numeric } from '../generation/generation.ts';

import type { Policy } from '../policy/policy.types.ts';
import type { Reasoning } from './reasoning.types.ts';

export const REASONING_KEYS = ['tools', 'enabled', 'limited', 'budget', 'history', 'cache'] as const;

export const reasoning: z.ZodMiniType<Reasoning> = z.strictObject({
  budget: numeric('max_tokens'),
  cache: z.optional(z.boolean()),
  enabled: z.optional(z.boolean()),
  history: z.optional(z.boolean()),
  limited: z.optional(z.literal(true)),
  tools: numeric('max_tokens'),
});

/**
 * Compare stored overrides, keeping explicit false distinct from automatic behavior.
 *
 * @param left Previous tool and reasoning values.
 * @param right Requested or verified values.
 *
 * @returns Whether every supported setting matches.
 */
export function isSameReasoning(left: Policy['reasoning'], right: Policy['reasoning']): boolean {
  return (left === null) === (right === null) && REASONING_KEYS.every((key) => left?.[key] === right?.[key]);
}

/**
 * Gate template-specific overrides independently of the tool result limit.
 *
 * @param before Model settings and template capabilities from the reviewed read.
 * @param next Proposed overrides.
 *
 * @returns Whether the edit preserves unsupported settings and has a usable budget.
 */
export function canEditReasoning(before: Policy, next: Policy['reasoning']): boolean {
  const current = before.reasoning;

  if (isSameReasoning(current, next)) {
    return true;
  }

  if (current === null || next === null || !reasoning.safeParse(next ?? {}).success) {
    return false;
  }

  if (isSameReasoning({ ...current, tools: next?.tools }, next)) {
    return true;
  }

  return before.thinkingDefault !== undefined && (before.canPreserve === true || current?.history === next?.history)
    && (!next?.limited || (next.enabled !== false && next.budget !== undefined))
    && (next?.limited === true || next?.budget === undefined || next.budget === current?.budget);
}

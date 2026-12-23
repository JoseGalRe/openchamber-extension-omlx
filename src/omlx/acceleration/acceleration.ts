import * as z from 'zod/mini';

import { modelId } from '../api/fields/fields.ts';
import { isSimpleId } from '../chat/chat.ts';

import type { Acceleration, Tuning } from './acceleration.types.ts';

const draft = modelId.check(z.refine(isSimpleId));

export const tuning: z.ZodMiniType<Tuning> = z.strictObject({
  block: z.nullable(z.literal([4, 8])),
  draft: z.nullable(draft),
  enabled: z.boolean(),
  group: z.literal([32, 64, 128]),
  quant: z.literal([0, 2, 4, 8]),
  verify: z.nullable(z.enum(['adaptive', 'dflash', 'off'])),
});

export const acceleration: z.ZodMiniType<Acceleration> = z.strictObject({
  choices: z.array(draft).check(z.maxLength(5000)),
  failed: z.boolean(),
  issue: z.nullable(z.enum(['conflict', 'incompatible', 'unresolved'])),
  revision: z.string().check(z.regex(/^[a-f0-9]{64}$/)),
  tuning,
});

/**
 * Compare effective settings independently of object key order.
 *
 * @param left Previously observed values.
 * @param right Proposed or verified values.
 *
 * @returns Whether the reviewed settings match.
 */
export function isSameTuning(left: Tuning, right: Tuning): boolean {
  return left.enabled === right.enabled && left.draft === right.draft && left.quant === right.quant
    && left.group === right.group && left.block === right.block && left.verify === right.verify;
}

/**
 * Require a reviewed, compatible target and an eligible auxiliary when enabling.
 *
 * @param current Target read from the server.
 * @param next Requested settings.
 *
 * @returns Whether this change can be submitted.
 */
export function canTune(current: Acceleration | undefined, next: Tuning): boolean {
  return Boolean(current && !current.issue && !isSameTuning(current.tuning, next)
    && (next.draft === null ? !next.enabled : current.choices.includes(next.draft)));
}

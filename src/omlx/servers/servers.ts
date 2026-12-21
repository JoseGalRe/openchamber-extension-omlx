import * as z from 'zod/mini';

import type { ServerInfo, ServerInput, ServerRef } from './servers.types.ts';

const positive = z.int().check(z.positive());
const name = z.string().check(z.minLength(1), z.maxLength(100), z.refine((value) => value.trim() === value));
const address = z.string().check(z.maxLength(2048));
const identity = { id: positive, revision: positive };

export const apiKey: z.ZodMiniString = z.string().check(
  z.minLength(1),
  z.maxLength(4096),
  z.refine((value) => {
    for (const character of value) {
      if (character < '!' || character > '~') {
        return false;
      }
    }

    return true;
  }),
);

export const serverRef: z.ZodMiniType<ServerRef> = z.strictObject(identity);

export const serverInfo: z.ZodMiniType<ServerInfo> = z.strictObject({
  ...identity,
  hasKey: z.boolean(),
  name,
  origin: address,
});

export const serverList: z.ZodMiniType<ServerInfo[]> = z.array(serverInfo);

export const serverInput: z.ZodMiniType<ServerInput> = z.strictObject({
  allowHttp: z.boolean(),
  apiKey: z.optional(z.nullable(apiKey)),
  name,
  origin: address,
  target: z.optional(serverRef),
});

/**
 * Accepts only HTTP or HTTPS origins without credentials or paths.
 *
 * @param value Untrusted input.
 *
 * @returns A canonical origin or null.
 */
export function normalizeOrigin(value: string): null | string {
  if (!/^https?:\/\/[^/?#@\\\s]+\/?$/i.test(value) || !URL.canParse(value)) {
    return null;
  }

  const url = new URL(value);

  return url.origin.length <= 2048 && url.href === `${url.origin}/` ? url.origin : null;
}

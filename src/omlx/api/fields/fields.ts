import * as z from 'zod/mini';

export const count: z.ZodMiniNumber = z.int().check(z.nonnegative());
export const metric: z.ZodMiniType<null | number | undefined> = z.nullish(z.number().check(z.nonnegative()));
export const modelId: z.ZodMiniString = z.string().check(z.minLength(1), z.maxLength(512));

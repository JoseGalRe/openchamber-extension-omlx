import * as z from 'zod/mini';

import type { ChatCompletionRequest } from './chat.types.ts';

const fields = z.record(z.string(), z.unknown());

const message = z.object({
  content: z.nullish(z.union([z.string(), z.array(fields)])),
  role: z.string(),
});

export const chatCompletionRequest: z.ZodMiniType<ChatCompletionRequest> = z.object({
  chat_template_kwargs: z.nullish(fields),
  messages: z.array(message),
  model: z.string(),
  reasoning_effort: z.nullish(z.union([z.string(), z.number()])),
  stream: z.optional(z.boolean()),
});

/**
 * Authorize the adapter's original request without buffering either stream or mutating its headers.
 *
 * @param request OpenCode request including its cancellation signal.
 * @param origin Stored server origin.
 * @param key Credential for this exact revision and origin.
 *
 * @returns The upstream response for OpenCode to consume.
 */
export function createChatCompletion(request: Request, origin: string, key: string): Promise<Response> {
  if (request.method !== 'POST' || request.url !== `${origin}/v1/chat/completions`) {
    throw new Error('Unexpected oMLX target. Refresh the extension.');
  }

  const headers = new Headers(request.headers);

  headers.set('Authorization', `Bearer ${key}`);

  return fetch(request, { headers, redirect: 'error' });
}

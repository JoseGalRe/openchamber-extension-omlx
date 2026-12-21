import * as z from 'zod/mini';

import { createChatCompletion } from '../chat.ts';

import type { Connection } from 'omlx/connection/connection.types.ts';

const tool = {
  function: {
    description: 'Get the verification code.',
    name: 'get_code',
    parameters: { properties: {}, type: 'object' },
  },
  type: 'function',
};

const part = z.object({
  function: z.object({ arguments: z.optional(z.string()), name: z.optional(z.string()) }),
  id: z.nullish(z.string()),
  index: z.literal(0),
});

const delta = z.object({ content: z.nullish(z.string()), tool_calls: z.nullish(z.array(part)) });

const chunk = z.object({
  choices: z.array(z.object({
    delta,
    finish_reason: z.nullish(z.string()),
  })).check(z.maxLength(1)),
});

async function completion(origin: string, key: string, model: string, messages: unknown[], signal: AbortSignal) {
  const request = new Request(`${origin}/v1/chat/completions`, {
    body: JSON.stringify({ max_tokens: 128, messages, model, stream: true, tools: [tool] }),
    headers: { 'Content-Type': 'application/json' },
    method: 'POST',
    signal,
  });

  const response = await createChatCompletion(request, origin, key);

  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error('Chat unavailable.');
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();

  let text = '';

  try {
    for (;;) {
      const next = await reader.read();

      if (next.done) {
        break;
      }

      text += next.value;

      if (text.length > 65_536) {
        throw new Error('Oversized tool response.');
      }
    }
  } finally {
    await reader.cancel();
  }

  return parseStream(text);
}

function parseStream(text: string) {
  const result = { args: '', content: '', finish: '', id: '', name: '' };

  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith('data:')) {
      continue;
    }

    const data = line.slice(5).trim();

    if (data === '[DONE]') {
      return result;
    }

    const [choice] = chunk.parse(JSON.parse(data)).choices;

    if (!choice) {
      continue;
    }

    result.content += choice.delta.content ?? '';
    result.finish = choice.finish_reason ?? result.finish;

    const calls = choice.delta.tool_calls ?? [];

    for (const call of calls) {
      result.id += call.id ?? '';
      result.name += call.function.name ?? '';
      result.args += call.function.arguments ?? '';
    }
  }

  throw new Error('Incomplete chat stream.');
}

/**
 * Check a streaming tool round trip with a fixed, inert result. Never execute model-supplied code.
 *
 * @param connection Previously authorized server.
 * @param model Loaded chat model.
 * @param signal Combined deadline and connection lifetime.
 *
 * @returns Whether the model called the expected tool and used its result.
 */
export async function canUseTools(connection: Connection, model: string, signal: AbortSignal): Promise<boolean> {
  const { apiKey, origin } = connection;

  if (!apiKey) {
    return false;
  }

  const prompt = { content: 'Call get_code once, then reply with only the code it returned.', role: 'user' };

  try {
    const call = await completion(origin, apiKey, model, [prompt], signal);

    if (call.finish !== 'tool_calls' || !call.id || call.name !== tool.function.name
      || !z.strictObject({}).safeParse(JSON.parse(call.args)).success) {
      return false;
    }

    const code = String(crypto.getRandomValues(new Uint16Array(1))[0]);
    const action = { function: { arguments: '{}', name: tool.function.name }, id: call.id, type: 'function' };

    const reply = await completion(origin, apiKey, model, [
      prompt,
      { content: null, role: 'assistant', tool_calls: [action] },
      { content: code, role: 'tool', tool_call_id: call.id },
    ], signal);

    return reply.finish === 'stop' && !reply.name && reply.content.trim() === code;
  } catch {
    // Upstream errors and malformed streams must never expose raw prompts or credentials.
    return false;
  }
}

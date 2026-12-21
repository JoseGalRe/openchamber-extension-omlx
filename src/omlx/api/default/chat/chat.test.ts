import { expect, it, vi } from 'vite-plus/test';

import { chatCompletionRequest, createChatCompletion } from './chat.ts';

it('requires model, messages and message roles while accepting the documented reasoning controls', () => {
  const body = {
    chat_template_kwargs: { enable_thinking: true },
    messages: [{ content: 'Hello', role: 'user' }],
    model: 'alpha',
    reasoning_effort: 'high',
    stream: true,
  };

  expect(chatCompletionRequest.parse(body)).toEqual(body);
  expect(chatCompletionRequest.safeParse({ messages: [] }).success).toBe(false);
  expect(chatCompletionRequest.safeParse({ model: 'alpha' }).success).toBe(false);
  expect(chatCompletionRequest.safeParse({ ...body, messages: [{ content: 'Hello' }] }).success).toBe(false);
});

it('authorizes only the exact POST and hands both streams through untouched', async ({ onTestFinished }) => {
  const origin = 'https://example.test';
  const url = `${origin}/v1/chat/completions`;
  const response = new Response('data: [DONE]\n\n');
  const send = vi.spyOn(globalThis, 'fetch').mockResolvedValue(response);

  onTestFinished(() => {
    vi.restoreAllMocks();
  });

  expect(() => createChatCompletion(new Request(url), origin, 'test-key')).toThrow('Unexpected oMLX target');

  expect(() => createChatCompletion(new Request(`${url}?other`, { method: 'POST' }), origin, 'test-key'))
    .toThrow('Unexpected oMLX target');

  expect(send).not.toHaveBeenCalled();

  const request = new Request(url, { body: '{"model":"alpha","messages":[]}', method: 'POST' });

  expect(await createChatCompletion(request, origin, 'test-key')).toBe(response);
  expect(send).toHaveBeenCalledWith(request, expect.objectContaining({ redirect: 'error' }));
  expect(new Headers(send.mock.calls[0]?.[1]?.headers).get('authorization')).toBe('Bearer test-key');
  expect(request.headers.has('authorization')).toBe(false);
  expect(request.bodyUsed).toBe(false);
  expect(response.bodyUsed).toBe(false);
});

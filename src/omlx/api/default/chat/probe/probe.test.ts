import { expect, it, vi } from 'vite-plus/test';

import { canUseTools } from './probe.ts';

it('rejects incomplete, oversized, malformed and unexpected calls without running a tool', async ({ onTestFinished }) => {
  const connection = { apiKey: 'local-key', origin: 'https://example.test' };
  const send = vi.spyOn(globalThis, 'fetch');
  const signal = new AbortController().signal;

  onTestFinished(() => {
    vi.restoreAllMocks();
  });

  expect(await canUseTools({ ...connection, apiKey: null }, 'alpha', signal)).toBe(false);
  expect(send).not.toHaveBeenCalled();

  for (const response of [
    new Response(null, { status: 204 }),
    new Response('Denied', { status: 403 }),
    new Response('data: {"choices":[]}\n\n'),
    new Response('x'.repeat(65_537)),
    new Response('data: invalid\n\n'),
    new Response('data: [DONE]\n\n'),
  ]) {
    send.mockResolvedValueOnce(response);
    expect(await canUseTools(connection, 'alpha', signal)).toBe(false);
  }

  const invalid = [['', 'get_code', '{}'], ['1', 'other', '{}'], ['1', 'get_code', '{"command":"unexpected"}']];

  for (const [id, name, args] of invalid) {
    const delta = { tool_calls: [{ function: { arguments: args, name }, id, index: 0 }] };
    const body = JSON.stringify({ choices: [{ delta, finish_reason: 'tool_calls' }] });

    send.mockResolvedValueOnce(new Response(`data: ${body}\n\ndata: [DONE]\n\n`));
    expect(await canUseTools(connection, 'alpha', signal)).toBe(false);
  }

  expect(send).toHaveBeenCalledTimes(9);
});

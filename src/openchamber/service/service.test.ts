import { once } from 'node:events';

import { expect, it } from 'vite-plus/test';

import { createService } from './service.ts';

import type { TestService } from './service.types.ts';

async function listen(token: string): Promise<TestService> {
  const server = createService(token, '/unused');

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  const address = server.address();

  if (!address || typeof address === 'string') {
    throw new Error('Expected a TCP listener.');
  }

  return {
    origin: `http://127.0.0.1:${address.port}`,
    async stop() {
      const closed = once(server, 'close');

      server.close();
      await closed;
    },
  };
}

const HEADERS = { authorization: 'Bearer test-token' };

it('rejects all requests without a configured token', async ({ onTestFinished }) => {
  const { origin, stop } = await listen('');

  onTestFinished(stop);

  const response = await fetch(`${origin}/health`, { headers: HEADERS });

  expect(response.status).toBe(401);
});

it('restricts readiness to authenticated GET requests', async ({ onTestFinished }) => {
  const { origin, stop } = await listen('test-token');
  const health = `${origin}/health`;

  onTestFinished(stop);

  const denied = await fetch(health);
  const response = await fetch(health, { headers: HEADERS });
  const unknown = await fetch(`${origin}/other`, { headers: HEADERS });
  const post = await fetch(health, { headers: HEADERS, method: 'POST' });

  expect(denied.status).toBe(401);
  expect(await response.json()).toEqual({ ready: true });
  expect(unknown.status).toBe(404);
  expect(post.status).toBe(405);
});

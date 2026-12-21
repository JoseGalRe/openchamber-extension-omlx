import { expect, it } from 'vite-plus/test';

import { fakeOmlx } from './fake-omlx.ts';

it('keeps health public and applies simulated authorization failures only to protected routes', async ({ onTestFinished }) => {
  const { origin, server, state } = await fakeOmlx();

  onTestFinished(() => {
    server.close();
    server.closeAllConnections();
  });

  const headers = { authorization: 'Bearer test-credential' };

  const denied = await fetch(`${origin}/api/status`);

  expect(denied.status).toBe(401);
  await denied.body?.cancel();

  state.deny = 403;

  const forbidden = await fetch(`${origin}/api/status`, { headers });

  expect(forbidden.status).toBe(403);
  await forbidden.body?.cancel();

  const health = await fetch(`${origin}/health`);

  expect(health.status).toBe(200);
  await expect(health.json()).resolves.toMatchObject({ status: 'healthy' });
});

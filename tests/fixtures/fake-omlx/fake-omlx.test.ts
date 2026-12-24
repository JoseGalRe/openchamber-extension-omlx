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

it('rejects rediscovery by GET and repeated file deletion', async ({ onTestFinished }) => {
  const { origin, server, state } = await fakeOmlx();

  onTestFinished(() => {
    server.close();
    server.closeAllConnections();
  });

  const headers = { authorization: 'Bearer test-credential' };

  const reload = await fetch(`${origin}/admin/api/reload`, { headers });

  expect(reload.status).toBe(404);

  await reload.body?.cancel();

  expect(state.writes).toEqual([]);

  const remove = () => fetch(`${origin}/admin/api/hf/models/beta`, { headers, method: 'DELETE' });
  const first = await remove();
  const repeated = await remove();

  expect(first.status).toBe(200);
  expect(repeated.status).toBe(404);

  await first.body?.cancel();
  await repeated.body?.cancel();

  expect(state.writes).toEqual(['/admin/api/hf/models/beta']);
});

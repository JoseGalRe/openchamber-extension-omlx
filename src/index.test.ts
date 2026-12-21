import { expect, it, vi } from 'vite-plus/test';

it('refuses to start the local service without an authentication token', async ({ onTestFinished }) => {
  onTestFinished(() => {
    vi.unstubAllEnvs();
  });

  vi.stubEnv('OPENCHAMBER_SERVICE_TOKEN', undefined);
  vi.stubEnv('OPENCHAMBER_SERVICE_PORT', '8765');
  vi.stubEnv('OPENCHAMBER_SERVICE_DATA_DIR', '/unused');

  await expect(import('./index.ts')).rejects.toThrow('oMLX requires a service port, token and data directory');
});

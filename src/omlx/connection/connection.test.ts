import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, it } from 'vite-plus/test';

import { readConnection } from './connection.ts';

it('requires explicit consent before importing a private HTTP connection', async ({ onTestFinished }) => {
  const directory = await mkdtemp(join(tmpdir(), 'omlx-connection-'));
  const path = join(directory, 'connection.json');

  onTestFinished(() => rm(directory, { force: true, recursive: true }));

  const input = { apiKey: 'test-credential', origin: 'http://Studio.test:8765/' };

  await writeFile(path, JSON.stringify(input), { mode: 0o600 });
  await expect(readConnection(directory)).rejects.toThrow('Expected an approved origin.');

  await writeFile(path, JSON.stringify({ ...input, allowHttp: true }));
  await expect(readConnection(directory)).resolves.toEqual({ apiKey: input.apiKey, origin: 'http://studio.test:8765' });
});

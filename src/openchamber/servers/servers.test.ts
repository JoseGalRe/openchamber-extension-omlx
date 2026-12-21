import { link, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { beforeEach, expect, it } from 'vite-plus/test';

import { normalizeOrigin } from 'omlx/servers/servers.ts';

import { openServers } from './servers.ts';

let directory: string;
let path: string;

beforeEach(({ onTestFinished }) => {
  onTestFinished(() => rm(directory, { force: true, recursive: true }));
});

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'omlx-store-'));
  path = join(directory, 'omlx.sqlite');
});

it('refuses hard links and unknown schemas without changing the stored data', async () => {
  const db = new DatabaseSync(path);

  db.exec('CREATE TABLE original (value INTEGER); INSERT INTO original VALUES (42); PRAGMA user_version = 3');
  await expect(openServers(directory)).rejects.toThrow('Unsupported');
  expect(db.prepare('SELECT value FROM original').get()?.value).toBe(42);
  db.close();
  await link(path, join(directory, 'other.sqlite'));
  await expect(openServers(directory)).rejects.toThrow('private');
});

it('rolls back failed imports and leaves the database available for recovery', async () => {
  const db = new DatabaseSync(path);

  db.exec('CREATE TABLE servers (id INTEGER)');
  await expect(openServers(directory)).rejects.toThrow('already exists');
  expect(db.prepare('PRAGMA user_version').get()?.user_version).toBe(0);
  expect(db.prepare('SELECT * FROM servers').all()).toEqual([]);
  db.close();
});

it('preserves both connections on a duplicate edit and rejects corrupt stored origins', async () => {
  const store = await openServers(directory);
  const first = { allowHttp: false, name: 'First', origin: 'https://example.test' };
  const second = { ...first, name: 'Second', origin: 'https://other.test' };
  const target = { id: 1, revision: 1 };

  try {
    expect(store.save(first)).toBe(1);
    expect(store.save(second)).toBe(2);
    expect(store.save({ ...second, target })).toBe('duplicate');
    expect(store.connection(target)).toEqual({ apiKey: null, origin: first.origin });

    const db = new DatabaseSync(path);

    db.exec('UPDATE servers SET origin = \'file:///private\' WHERE id = 1');
    db.close();
    expect(() => store.connection(target)).toThrow('Invalid stored origin');
    expect(normalizeOrigin(`https://${'a'.repeat(2048)}`)).toBeNull();
  } finally {
    store.close();
  }
});

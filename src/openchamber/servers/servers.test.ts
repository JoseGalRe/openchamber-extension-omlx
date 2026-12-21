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

  db.exec('CREATE TABLE original (value INTEGER); INSERT INTO original VALUES (42); PRAGMA user_version = 4');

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

it('migrates schema 2 without replacing the catalog and clears settings on an origin change', async () => {
  const db = new DatabaseSync(path);
  const origin = 'https://studio.test';
  const target = { id: 9, revision: 7 };
  const input = { id: 'alpha', parameters: { temperature: 0 }, revision: 0, visible: false };

  db.exec(`CREATE TABLE servers (
    id INTEGER PRIMARY KEY AUTOINCREMENT, revision INTEGER, name TEXT, origin TEXT UNIQUE, api_key TEXT, chat_models TEXT
  ) STRICT; PRAGMA user_version = 2`);

  db.prepare('INSERT INTO servers VALUES (9, 7, ?, ?, ?, ?)').run('Studio', origin, 'key', '[{"id":"alpha"}]');

  const store = await openServers(directory);

  try {
    expect(db.prepare('PRAGMA user_version').get()?.user_version).toBe(3);
    expect(store.connection(target)).toEqual({ apiKey: 'key', origin });
    expect(store.configure(target, input)).toMatchObject({ ...input, revision: 1 });
    expect(store.save({ allowHttp: false, apiKey: null, name: 'Lab', origin: 'https://lab.test', target })).toBe(9);

    expect(db.prepare('SELECT chat_settings, chat_models FROM servers').get()).toEqual({
      chat_models: null,
      chat_settings: '[]',
    });
  } finally {
    store.close();
    db.close();
  }
});

it('rolls back the entire migration when a later schema step fails', async () => {
  const db = new DatabaseSync(path);

  try {
    db.exec('CREATE TABLE servers (id INTEGER, chat_settings TEXT); PRAGMA user_version = 1');

    await expect(openServers(directory)).rejects.toThrow('duplicate column');

    expect(db.prepare('PRAGMA user_version').get()?.user_version).toBe(1);
    expect(db.prepare('PRAGMA table_info(servers)').all().map((row) => row.name)).toEqual(['id', 'chat_settings']);
  } finally {
    db.close();
  }
});

it('refuses oversized preferences and never reports an ignored update as saved', async () => {
  const store = await openServers(directory);
  const db = new DatabaseSync(path);
  const target = { id: 1, revision: 1 };
  const edit = { id: 'alpha', parameters: {}, revision: 0, visible: true };

  try {
    store.save({ allowHttp: false, name: 'Studio', origin: 'https://example.test' });

    const fill = db.prepare(`UPDATE servers SET chat_models = '[{"id":"alpha"}]', chat_settings = ?`);
    const stop = ['a'.repeat(128), 'b'.repeat(128)];
    const entries = Array.from({ length: 3000 }, (_, index) => ({
      ...edit,
      id: `model-${index}`,
      parameters: { stop },
      tools: false,
    }));

    fill.run(JSON.stringify(entries));

    expect(() => store.configure(target, edit)).toThrow('storage limits');

    fill.run('[]');

    db.exec('CREATE TRIGGER ignore_update BEFORE UPDATE ON servers BEGIN SELECT RAISE(IGNORE); END');

    expect(store.configure(target, edit)).toBeNull();
  } finally {
    store.close();
    db.close();
  }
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

import { closeSync, constants, fchmodSync, fstatSync, openSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { chatModels } from 'omlx/chat/chat.ts';
import { readConnection } from 'omlx/connection/connection.ts';
import { isCompatible, readSettings } from 'omlx/generation/generation.ts';
import { apiKey, normalizeOrigin, serverInfo } from 'omlx/servers/servers.ts';

import type { ServerStore } from './servers.types.ts';
import type { Connection } from 'omlx/connection/connection.types.ts';
import type { Snapshot } from 'omlx/models/models.types.ts';
import type { ServerInput, ServerRef } from 'omlx/servers/servers.types.ts';

async function initialize(db: DatabaseSync, directory: string) {
  const version = db.prepare('PRAGMA user_version').get()?.user_version;

  if (version === 3) {
    return;
  }

  if (version === 1 || version === 2) {
    db.exec('BEGIN IMMEDIATE');

    try {
      if (version === 1) {
        db.exec('ALTER TABLE servers ADD COLUMN chat_models TEXT');
      }

      db.exec(`ALTER TABLE servers ADD COLUMN chat_settings TEXT NOT NULL DEFAULT '[]'; PRAGMA user_version = 3; COMMIT`);
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }

    return;
  }

  if (version !== 0) {
    throw new Error('Unsupported oMLX database version.');
  }

  let legacy: Connection | undefined;

  try {
    legacy = await readConnection(directory);
  } catch (error) {
    if (!(error instanceof Error) || !('code' in error) || error.code !== 'ENOENT') {
      throw error;
    }
  }

  db.exec('BEGIN IMMEDIATE');

  try {
    db.exec(`CREATE TABLE servers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      revision INTEGER NOT NULL DEFAULT 1,
      name TEXT NOT NULL,
      origin TEXT NOT NULL UNIQUE,
      api_key TEXT,
      chat_models TEXT,
      chat_settings TEXT NOT NULL DEFAULT '[]'
    ) STRICT`);

    if (legacy) {
      db.prepare('INSERT INTO servers (name, origin, api_key) VALUES (?, ?, ?)')
        .run('oMLX', legacy.origin, legacy.apiKey);
    }

    db.exec('PRAGMA user_version = 3; COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

/**
 * Opens the private SQLite database and applies pending migrations.
 *
 * @param directory Private extension data directory.
 *
 * @returns The store to close on service shutdown.
 */
export async function openServers(directory: string): Promise<ServerStore> {
  const path = join(directory, 'omlx.sqlite');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Fixed database name under the host's private root.
  const file = openSync(path, constants.O_CREAT | constants.O_RDWR | constants.O_NOFOLLOW | constants.O_NONBLOCK, 0o600);

  try {
    const stat = fstatSync(file);

    if (!stat.isFile() || stat.nlink !== 1 || (process.getuid && stat.uid !== process.getuid())) {
      throw new Error('Expected a private oMLX database.');
    }

    fchmodSync(file, 0o600);
  } finally {
    closeSync(file);
  }

  const db = new DatabaseSync(path);

  try {
    db.exec('PRAGMA secure_delete = ON; PRAGMA trusted_schema = OFF');
    await initialize(db, directory);

    const list = db.prepare('SELECT id, revision, name, origin, api_key IS NOT NULL AS hasKey FROM servers ORDER BY id');

    const lookup = db.prepare('SELECT origin, api_key FROM servers WHERE id = ? AND revision = ?');

    const insert = db.prepare('INSERT INTO servers (name, origin, api_key) VALUES (?, ?, ?) ON CONFLICT(origin) DO NOTHING');

    const update = db.prepare(`UPDATE OR IGNORE servers SET name = ?, origin = ?, api_key = ?, chat_models = NULL,
      chat_settings = CASE WHEN origin = ? THEN chat_settings ELSE '[]' END,
      revision = revision + 1
      WHERE id = ? AND revision = ?`);

    const publish = db.prepare(`UPDATE servers SET chat_models = ?
      WHERE id = ? AND revision = ? AND origin = ? AND chat_models IS NOT ?`);

    const remove = db.prepare('DELETE FROM servers WHERE id = ? AND revision = ?');

    const catalog = db.prepare('SELECT chat_models, chat_settings FROM servers WHERE id = ? AND revision = ?');

    const configure = db.prepare(`UPDATE servers SET chat_settings = ?
      WHERE id = ? AND revision = ? AND chat_settings = ? AND chat_models = ?`);

    function connection(target: ServerRef): Connection | null {
      const { id, revision } = target;

      const row = lookup.get(id, revision);

      if (!row) {
        return null;
      }

      if (typeof row.origin !== 'string' || normalizeOrigin(row.origin) !== row.origin) {
        throw new Error('Invalid stored origin.');
      }

      return { apiKey: row.api_key === null ? null : apiKey.parse(row.api_key), origin: row.origin };
    }

    function save(input: ServerInput): ReturnType<ServerStore['save']> {
      const { name, target } = input;

      const origin = normalizeOrigin(input.origin);

      if (!origin || (origin.startsWith('http:') && !input.allowHttp)) {
        return 'invalid-origin';
      }

      if (!target) {
        const result = insert.run(name, origin, input.apiKey ?? null);

        return result.changes ? Number(result.lastInsertRowid) : 'duplicate';
      }

      const previous = connection(target);

      if (!previous) {
        return 'stale';
      }

      if (origin !== previous.origin && previous.apiKey && input.apiKey === undefined) {
        return 'replace-key';
      }

      const key = input.apiKey === undefined ? previous.apiKey : input.apiKey;
      const result = update.run(name, origin, key, origin, target.id, target.revision);

      return result.changes ? target.id : 'duplicate';
    }

    return {
      close: () => db.close(),
      configure(target, edit, verified) {
        const row = catalog.get(target.id, target.revision);

        if (typeof row?.chat_models !== 'string' || typeof row.chat_settings !== 'string') {
          return null;
        }

        const model = chatModels.parse(JSON.parse(row.chat_models)).find((item) => item.id === edit.id);
        const settings = readSettings(row.chat_settings);
        const current = settings.get(edit.id);

        if (!model || !isCompatible(model, edit.parameters) || edit.revision !== (current?.revision ?? 0)) {
          return null;
        }

        const next = { ...edit, revision: edit.revision + 1, tools: verified ?? current?.tools ?? false };

        settings.set(edit.id, next);

        const text = JSON.stringify(settings.values().toArray());

        if (settings.size > 5000 || Buffer.byteLength(text) > 1_000_000) {
          throw new Error('Chat settings exceed storage limits.');
        }

        const result = configure.run(text, target.id, target.revision, row.chat_settings, row.chat_models);

        return result.changes ? next : null;
      },
      connection,
      list: () => {
        return list.all().map((row) => serverInfo.parse({ ...row, hasKey: row.hasKey === 1 }));
      },
      publish(target: ServerRef, view: Snapshot) {
        const issues = [view.inventoryError, view.catalogError];
        const isRevoked = issues.some((issue) => issue && ['forbidden', 'missing-key', 'unauthorized'].includes(issue));

        if (!isRevoked && issues.some(Boolean)) {
          return view;
        }

        const eligible = view.models.filter((model) => model.chat)
          .map(({ context, id, images, reasoningLevels }) => ({ context, id, images, reasoningLevels }));

        const text = !isRevoked && eligible.length > 0 ? JSON.stringify(eligible) : null;

        publish.run(text, target.id, target.revision, view.origin, text);

        if (!text) {
          return view;
        }

        const settings = readSettings(catalog.get(target.id, target.revision)?.chat_settings);

        return {
          ...view,
          models: view.models.map((model) => model.chat ? { ...model, settings: settings.get(model.id) } : model),
        };
      },
      remove: ({ id, revision }: ServerRef) => {
        return Boolean(remove.run(id, revision).changes);
      },
      save,
    };
  } catch (error) {
    db.close();
    throw error;
  }
}

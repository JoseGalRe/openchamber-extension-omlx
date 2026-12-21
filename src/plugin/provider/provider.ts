import { lstatSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { createChatCompletion } from 'omlx/api/default/chat/chat.ts';
import { CHAT_ADAPTER, chatModels, chatVariants, pluginProviderId } from 'omlx/chat/chat.ts';
import { contextLimit, defaultOutput, isCompatible, readSettings } from 'omlx/generation/generation.ts';
import { apiKey, normalizeOrigin, serverInfo } from 'omlx/servers/servers.ts';

import type { Context, Definition, Plugin } from './provider.types.ts';
import type { ChatModel } from 'omlx/chat/chat.types.ts';
import type { ChatSettings } from 'omlx/generation/generation.types.ts';

function definition(
  id: string,
  name: string,
  origin: string,
  models: ChatModel[],
  settings: Map<string, ChatSettings>,
): Definition {
  return {
    info: {
      activation: 'enabled',
      id,
      name: `oMLX - ${name}`,
      package: CHAT_ADAPTER,
      settings: { baseURL: `${origin}/v1` },
    },
    models: models.filter((model) => settings.get(model.id)?.visible !== false).map((model) => {
      const entry = settings.get(model.id);
      const variants = chatVariants(model.reasoningLevels);

      // The context budget belongs to OpenCode and is never a chat completion field.
      const { context: requested, ...overrides } = entry?.parameters ?? {};

      const context = contextLimit(model, requested);
      const values = isCompatible(model, { ...overrides, context }) ? overrides : {};

      const { reasoning_effort: effort, ...parameters } = values;

      const preset = variants.find((variant) => variant.id === effort)?.body;

      return {
        body: { ...parameters, ...preset },
        capabilities: {
          input: model.images ? ['text', 'image'] : ['text'],
          output: ['text'],
          tools: entry?.tools ?? false,
        },
        cost: [],
        enabled: true,
        id: model.id,
        limit: {
          context,
          output: parameters.max_tokens ?? defaultOutput(context),
        },
        modelID: model.id,
        name: model.id,
        providerID: id,
        status: 'active',
        time: {
          released: 0,
        },
        // OpenCode merges overlays recursively. Auto and Off must clear a saved named effort.
        variants: preset
          ? variants.map((variant) => ({
              ...variant,
              body: { chat_template_kwargs: null, reasoning_effort: null, ...variant.body },
            }))
          : variants,
      };
    }),
  };
}

function databaseVersion(path: string) {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Fixed guest database path, verified before opening.
  const stat = lstatSync(path, { throwIfNoEntry: false });

  if (!stat) {
    return null;
  }

  if (!stat.isFile() || stat.nlink !== 1 || (process.getuid && (stat.uid !== process.getuid() || (stat.mode & 0o077)))) {
    throw new Error('Expected a private oMLX database.');
  }

  return `${stat.ino}:${stat.ctimeMs}:${stat.mtimeMs}`;
}

function read<T>(path: string, query: (db: DatabaseSync) => T) {
  const db = new DatabaseSync(path, { readOnly: true });

  try {
    db.exec('PRAGMA trusted_schema = OFF; PRAGMA query_only = ON');

    return query(db);
  } finally {
    db.close();
  }
}

function catalog(path: string) {
  return read(path, (db) => {
    if (db.prepare('PRAGMA user_version').get()?.user_version !== 3) {
      return [];
    }

    const rows = db.prepare(`SELECT id, revision, name, origin, chat_models, chat_settings FROM servers
      WHERE api_key IS NOT NULL AND chat_models IS NOT NULL ORDER BY id`).all();

    return rows.map(({ chat_models: text, chat_settings: settings, ...info }) => {
      const server = serverInfo.parse({ ...info, hasKey: true });

      if (typeof text !== 'string' || typeof settings !== 'string' || normalizeOrigin(server.origin) !== server.origin) {
        throw new Error('Invalid oMLX catalog.');
      }

      const models = chatModels.parse(JSON.parse(text));
      const provider = definition(pluginProviderId(server.id), server.name, server.origin, models, readSettings(settings));

      return { provider, server, settings, text };
    }).filter(({ provider }) => provider.models.length > 0);
  });
}

async function setup(ctx: Context): Promise<() => void> {
  const root = process.env.OPENCHAMBER_DATA_DIR || join(homedir(), '.config', 'openchamber');
  const path = join(root, 'guest-data', 'omlx', 'omlx.sqlite');
  const registered = new Map<string, ReturnType<typeof catalog>[number]>();

  let version = databaseVersion(path);
  let sources = version ? catalog(path) : [];
  let isIntegrationsChanged = true;
  let occupied = new Set<string>();
  let isDisposed = false;
  let timer: ReturnType<typeof setTimeout>;

  // OpenCode applies configured providers after external transforms. Their integrations
  // reserve those IDs even when the provider editor cannot see them yet.
  await ctx.integration.transform(() => {
    isIntegrationsChanged = true;
  });

  async function readIntegrations() {
    isIntegrationsChanged = false;

    const { data } = await ctx.integration.list();

    occupied = new Set(data.map(({ id }) => id));
  }

  await readIntegrations();

  await ctx.provider.transform((editor) => {
    registered.clear();

    for (const source of sources) {
      const id = source.provider.info.id;

      if (occupied.has(id) || editor.get(id)) {
        continue;
      }

      editor.add(source.provider);
      registered.set(id, source);
    }
  });

  // Keep the credential out of provider metadata and other plugins' request headers.
  await ctx.session.hook('http.request', async (event) => {
    const source = registered.get(event.model.providerID);

    if (!source || event.response) {
      return;
    }

    if (isIntegrationsChanged) {
      const { data } = await ctx.integration.list();

      if (data.some(({ id }) => id === event.model.providerID)) {
        return;
      }
    }

    const { provider, server, settings, text } = source;

    if (provider.models.every((model) => model.id !== event.model.id) || !databaseVersion(path)) {
      throw new Error('Unexpected oMLX target. Refresh the extension.');
    }

    const row = read(path, (db) => db.prepare(`SELECT api_key FROM servers
      WHERE id = ? AND revision = ? AND origin = ? AND chat_models = ? AND chat_settings = ?`)
      .get(server.id, server.revision, server.origin, text, settings));

    const key = apiKey.safeParse(row?.api_key);

    if (!key.success) {
      throw new Error('The oMLX connection changed. Refresh the extension.');
    }

    event.response = await createChatCompletion(event.request, server.origin, key.data);
  });

  async function refresh() {
    try {
      const next = databaseVersion(path);

      if (next !== version || isIntegrationsChanged) {
        if (isIntegrationsChanged) {
          await readIntegrations();
        }

        if (isDisposed) {
          return;
        }

        sources = next ? catalog(path) : [];
        await ctx.provider.reload();
        version = next;
      }
    } catch {
      isIntegrationsChanged = true;
      process.emitWarning('oMLX: cannot reload the local catalog. Retrying.');
    } finally {
      if (!isDisposed) {
        timer = setTimeout(refresh, 3000);
      }
    }
  }

  timer = setTimeout(refresh, 3000);

  return () => {
    isDisposed = true;
    clearTimeout(timer);
    registered.clear();
  };
}

const plugin: Plugin = { id: 'openchamber-omlx', setup };

export default plugin;

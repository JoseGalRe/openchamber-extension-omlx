import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { join } from 'node:path';

import * as z from 'zod/mini';

import { apiKey, normalizeOrigin } from '../servers/servers.ts';

import type { Connection } from './connection.types.ts';

const settings = z.strictObject({
  allowHttp: z.optional(z.boolean()),
  apiKey: z.optional(apiKey),
  origin: z.string(),
});

/**
 * Validates a private legacy connection before importing it.
 *
 * @param directory Private extension data directory.
 *
 * @returns The normalized connection.
 */
export async function readConnection(directory: string): Promise<Connection> {
  const flags = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- Fixed file under the host's private data root.
  const file = await open(join(directory, 'connection.json'), flags);

  try {
    const stat = await file.stat();

    const isPublic = process.getuid && (stat.uid !== process.getuid() || (stat.mode & 0o077) !== 0);

    if (isPublic || !stat.isFile() || stat.size > 8192) {
      throw new Error('Expected a private configuration file.');
    }

    const contents = await file.readFile();
    const config = settings.parse(JSON.parse(contents.toString('utf8')));
    const origin = normalizeOrigin(config.origin);

    if (!origin || (origin.startsWith('http:') && !config.allowHttp)) {
      throw new Error('Expected an approved origin.');
    }

    return { apiKey: config.apiKey ?? null, origin };
  } finally {
    await file.close();
  }
}

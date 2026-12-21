import { serverRef } from 'omlx/servers/servers.ts';

import type { ServerRef } from 'omlx/servers/servers.types.ts';
import type { GuestItem, GuestLinkItem } from '@openchamber/sdk';

/**
 * Address a saved revision without sharing the connection details with the host.
 *
 * @param server Row selected in Work Status.
 *
 * @returns An item for the extension's own panel.
 */
export function serverLink(server: ServerRef): GuestLinkItem {
  return { identifier: `server:${server.id}:${server.revision}`, kind: 'link' };
}

/**
 * Accept only links to a stored server revision.
 *
 * @param item Initial or subsequent item delivered by the host.
 *
 * @returns The requested revision, or undefined for unrelated or malformed items.
 */
export function readServerLink(item: GuestItem | null): ServerRef | undefined {
  if (item?.kind !== 'link') {
    return undefined;
  }

  const match = /^server:(\d+):(\d+)$/u.exec(item.identifier);

  return match ? serverRef.safeParse({ id: Number(match[1]), revision: Number(match[2]) }).data : undefined;
}

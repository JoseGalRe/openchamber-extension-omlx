import { createServer } from 'node:http';

import type { Server } from 'node:http';

/**
 * Creates the loopback service used by the extension host.
 *
 * @param token Bearer token supplied by OpenChamber for this process.
 *
 * @returns An HTTP server ready to bind to the host's port.
 */
export function createService(token: string): Server {
  return createServer((request, response) => {
    response.setHeader('Cache-Control', 'no-store');

    if (!token || request.headers.authorization !== `Bearer ${token}`) {
      response.writeHead(401).end();
    } else if (request.url !== '/health') {
      response.writeHead(404).end();
    } else if (request.method === 'GET') {
      response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ ready: true }));
    } else {
      response.writeHead(405, { Allow: 'GET' }).end();
    }
  });
}

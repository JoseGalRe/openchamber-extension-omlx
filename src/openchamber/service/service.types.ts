import type { ServerStore } from '../servers/servers.types.ts';
import type { ServerRef } from 'omlx/servers/servers.types.ts';

/**
 * Completes an authenticated service request with JSON.
 *
 * @param status HTTP response status.
 * @param payload Public, credential-free response.
 *
 * @example send(200, store.list())
 */
export type Send = (status: number, payload: unknown) => void;

/**
 * Connection revision and response channel for one request.
 */
export type Target = {
  /**
   * Writes the result to the requesting frame.
   */
  send: Send;
  /**
   * Storage owned by the local service.
   */
  store: ServerStore;
  /**
   * Existing server and expected revision.
   */
  target: ServerRef;
};

/**
 * Isolated loopback listener owned by a service test.
 */
export type TestService = {
  /**
   * Local origin with an ephemeral port.
   */
  origin: string;
  /**
   * Stops accepting requests and waits for the server to close.
   *
   * @example await service.stop()
   *
   * @returns A promise that resolves after shutdown.
   */
  stop: () => Promise<void>;
};

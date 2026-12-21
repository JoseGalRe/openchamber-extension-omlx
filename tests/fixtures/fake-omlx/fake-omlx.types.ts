import type { ModelStatus } from 'omlx/api/default/models/models.types.ts';
import type { Server } from 'node:http';

/**
 * Inventory row returned by the loopback server.
 */
export type FakeModel = ModelStatus & {
  /**
   * Private path that must never reach a frame.
   */
  model_path?: string;
};

/**
 * Controls and observations shared by the simulated endpoints.
 */
export type State = {
  /**
   * Number of active requests.
   */
  active: number;
  /**
   * Calls to the administrative endpoint.
   */
  activityReads: number;
  /**
   * Reject administrative reads only.
   */
  adminDenied: boolean;
  /**
   * Gate used to hold a write in flight.
   */
  block: Promise<void>;
  /**
   * Model IDs received in chat requests.
   */
  chats: string[];
  /**
   * HTTP error status for protected routes, or zero.
   */
  deny: number;
  /**
   * Reject residency changes only.
   */
  denyWrites: boolean;
  /**
   * Total generated tokens across current requests.
   */
  generated: number;
  /**
   * Return a startup response to health probes.
   */
  loading: boolean;
  /**
   * Drop the response after applying a change.
   */
  lost: boolean;
  /**
   * Return an invalid inventory.
   */
  malformed: boolean;
  /**
   * Models reported by this source.
   */
  models: FakeModel[];
  /**
   * Redirect inventory requests.
   */
  redirect: boolean;
  /**
   * Queued requests.
   */
  waiting: number;
  /**
   * Ordered mutation paths received by the server.
   */
  writes: string[];
};

/**
 * Isolated oMLX instance owned by a test.
 */
export type FakeServer = {
  /**
   * Normalized server origin without an API path.
   */
  origin: string;
  /**
   * HTTP server to close during teardown.
   */
  server: Server;
  /**
   * Mutable server controls and observations.
   */
  state: State;
};

import type { ModelStatus } from 'omlx/api/default/models/models.types.ts';
import type { Server } from 'node:http';

/**
 * Inventory row returned by the loopback server.
 */
export type FakeModel = ModelStatus & {
  /**
   * Whether this target advertises speculative decoding.
   */
  dflash_compatible?: boolean;
  /**
   * Simulated attachment error, visible only to the admin client.
   */
  drafter_error?: string;
  /**
   * Whether the checkpoint can serve as a DFlash draft.
   */
  is_dflash_draft?: boolean;
  /**
   * Private path that must never reach a frame.
   */
  model_path?: string;
  /**
   * Template support for reasoning history.
   */
  preserve_thinking_default?: boolean;
  /**
   * Whether the template enables reasoning by default.
   */
  thinking_default?: boolean;
  /**
   * Optional per-model timeout on the simulated server.
   */
  ttl_seconds?: null | number;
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
   * Whether there is queued benchmark work.
   */
  benchmark: boolean;
  /**
   * Gate used to hold a write in flight.
   */
  block: Promise<void>;
  /**
   * Model IDs received in chat requests.
   */
  chats: string[];
  /**
   * Canonical ID used by default, if configured.
   */
  defaultModel: null | string;
  /**
   * Simulate a server deferring a required unload.
   */
  deferred?: boolean;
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
   * Additional model metadata to exercise replacement safeguards.
   */
  metadata?: Record<string, unknown>;
  /**
   * Models reported by this source.
   */
  models: FakeModel[];
  /**
   * Sampling recommendations returned by generation_config and used by reset.
   */
  recommendations: Record<string, number>;
  /**
   * Redirect inventory requests.
   */
  redirect: boolean;
  /**
   * Server version used to check snapshot compatibility.
   */
  version: string;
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

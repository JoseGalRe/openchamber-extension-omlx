import type { Activity } from 'omlx/activity/activity.types.ts';
import type { Result } from 'omlx/client/client.types.ts';
import type { ChatEdit, ChatSettings } from 'omlx/generation/generation.types.ts';
import type { LibraryPage, LibraryRequest } from 'omlx/library/library.types.ts';
import type { Command, Job, Snapshot } from 'omlx/models/models.types.ts';
import type { Policy, PolicyRequest } from 'omlx/policy/policy.types.ts';
import type { ServerInfo, ServerInput, ServerRef } from 'omlx/servers/servers.types.ts';
import type { Period, Usage } from 'omlx/usage/usage.types.ts';
import type { GuestRequest, GuestRequestResult } from '@openchamber/sdk';

/**
 * Host bridge used by the frames.
 */
export type ServiceHost = {
  /**
   * Local service response from OpenChamber.
   *
   * @param request Authenticated service request.
   *
   * @example host.serviceRequest(request)
   *
   * @returns Local service response from OpenChamber.
   */
  serviceRequest: (request: GuestRequest) => Promise<GuestRequestResult>;
};

/**
 * Result of saving or removing a connection.
 */
export type Saved = {
  /**
   * Stable identifier within the owning catalog.
   */
  id: number;
  /**
   * Connections in stable ID order.
   */
  servers: ServerInfo[];
};

/**
 * Typed operations exposed through the host bridge.
 */
export type Api = {
  /**
   * Live server counters.
   *
   * @param server Selected server.
   *
   * @example api.activity(server)
   *
   * @returns Live server counters.
   */
  activity: (server: ServerRef) => Promise<Result<Activity>>;
  /**
   * Accepted job or failure code.
   *
   * @param server Selected server.
   * @param input Validated operation input.
   *
   * @example api.change(server, input)
   *
   * @returns Accepted job or failure code.
   */
  change: (server: ServerRef, input: Command) => Promise<Result<Job>>;
  /**
   * Save generation overrides or explicitly test tool support.
   *
   * @param server Selected server revision.
   * @param edit Model and settings revision.
   * @param action Local edit or confirmed probe.
   *
   * @example api.configure(server, edit, 'chat')
   *
   * @returns Updated settings or a safe failure.
   */
  configure: (server: ServerRef, edit: ChatEdit, action: 'chat' | 'probe') => Promise<Result<ChatSettings>>;
  /**
   * Validated server inventory.
   *
   * @param server Selected server.
   *
   * @example api.inspect(server)
   *
   * @returns Validated server inventory.
   */
  inspect: (server: ServerRef) => Promise<Result<Snapshot>>;
  /**
   * Read or update the selected library.
   *
   * @param server Stored server and revision.
   * @param input Validated library operation.
   *
   * @example api.library(server, { tasks: true })
   *
   * @returns The requested page or a service problem.
   */
  library: (server: ServerRef, input: LibraryRequest) => Promise<Result<LibraryPage>>;
  /**
   * Available servers.
   *
   * @example api.list()
   *
   * @returns Available servers.
   */
  list: () => Promise<Result<ServerInfo[]>>;
  /**
   * Inspect or apply reviewed settings on a saved oMLX server.
   *
   * @param server Selected revision.
   * @param input Read or confirmed edit.
   *
   * @example await api.policy(server, { id: 'alpha' })
   *
   * @returns Verified settings or a public problem.
   */
  policy: (server: ServerRef, input: PolicyRequest) => Promise<Result<Policy>>;
  /**
   * Remaining connections and removed ID.
   *
   * @param server Selected server.
   *
   * @example api.remove(target)
   *
   * @returns Remaining connections and removed ID.
   */
  remove: (server: ServerRef) => Promise<Result<Saved>>;
  /**
   * Updated connections and saved ID.
   *
   * @param input Validated operation input.
   *
   * @example api.save(input)
   *
   * @returns Updated connections and saved ID.
   */
  save: (input: ServerInput) => Promise<Result<Saved>>;
  /**
   * Read history independently from live activity.
   *
   * @param server Saved server and revision.
   * @param range Server calendar range.
   *
   * @example api.usage(server, 'today')
   *
   * @returns Historical counts or a public error.
   */
  usage: (server: ServerRef, range: Period) => Promise<Result<Usage>>;
};

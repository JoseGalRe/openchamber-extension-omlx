import type { GetEndpoint } from 'omlx/api/api.types.ts';
import type { Result } from 'omlx/client/client.types.ts';
import type { Variant } from 'omlx/library/library.types.ts';
import type { Problem } from 'omlx/models/models.types.ts';

/**
The same authenticated, bounded transport used by model administration.
 */
export type LibraryTransport = {
  /**
   * Prepare a read, including a read-only update check when a body is supplied.
   *
   * @param endpoint Fixed route and schema.
   * @param body Repository IDs for the update check.
   *
   * @example get(listPolicies)()
   *
   * @returns A validated request.
   */
  get: <T>(endpoint: GetEndpoint<T>, body?: string) => () => Promise<Result<T>>;
  /**
   * Submit one administrative change.
   *
   * @param path Validated server route.
   * @param method Mutation method.
   * @param body Serialized downloader options.
   *
   * @example write('/admin/api/reload', 'POST')
   *
   * @returns Failure or null before verification.
   */
  write: (path: string, method: 'DELETE' | 'POST', body?: string) => Promise<null | Problem>;
};

/**
Remote files kept inside the service for validation before a download.
 */
export type Selection = Variant & {
  /**
  Exact server-reported files or null for a whole repository.
   */
  files: null | string[];
};

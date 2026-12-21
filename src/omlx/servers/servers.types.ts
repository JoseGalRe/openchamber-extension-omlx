/**
 * Optimistic concurrency token required for an existing server.
 */
export type ServerRef = {
  /**
   * Persistent SQLite row ID.
   */
  id: number;
  /**
   * Version incremented on each edit.
   */
  revision: number;
};

/**
 * Public connection data available to frames.
 */
export type ServerInfo = ServerRef & {
  /**
   * Whether the service has a credential for this origin.
   */
  hasKey: boolean;
  /**
   * User-visible server name.
   */
  name: string;
  /**
   * Normalized server origin without an API path.
   */
  origin: string;
};

/**
 * Validated connection edit. A missing target creates a new server.
 */
export type ServerInput = {
  /**
   * Explicit consent to send credentials over plain HTTP.
   */
  allowHttp: boolean;
  /**
   * New credential. Null removes it; omission keeps it for an unchanged origin.
   */
  apiKey?: null | string | undefined;
  /**
   * User-visible server name.
   */
  name: string;
  /**
   * Normalized server origin without an API path.
   */
  origin: string;
  /**
   * Existing server revision, omitted for creation.
   */
  target?: ServerRef | undefined;
};

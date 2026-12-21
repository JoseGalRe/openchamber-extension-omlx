/**
 * Private credentials bound to a normalized origin.
 */
export type Connection = {
  /**
   * Stored bearer credential or null for public health only.
   */
  readonly apiKey: null | string;
  /**
   * Normalized server origin without an API path.
   */
  readonly origin: string;
};

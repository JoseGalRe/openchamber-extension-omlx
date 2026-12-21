import type { FIELDS } from './generation.ts';

/**
 * Local context budget and numeric overrides accepted by the chat adapter.
 */
export type NumericField = keyof typeof FIELDS;

/**
 * Explicit values only. Missing properties inherit the adapter and server defaults.
 */
export type Parameters = Partial<Record<NumericField, number | undefined>> & {
  /**
   * Default reasoning variant for requests without an explicit choice.
   */
  reasoning_effort?: string | undefined;
  /**
   * Literal end sequences, in order.
   */
  stop?: string[] | undefined;
};

/**
 * Optimistic edit scoped to a single server revision and model.
 */
export type ChatEdit = {
  /**
   * Catalog ID, independent of residency.
   */
  id: string;
  /**
   * Generation overrides for the automatic provider.
   */
  parameters: Parameters;
  /**
   * Last observed settings revision, zero for a new entry.
   */
  revision: number;
  /**
   * Include this model in the automatic provider.
   */
  visible: boolean;
};

/**
 * Persisted settings and evidence owned by the service.
 */
export type ChatSettings = ChatEdit & {
  /**
   * Only the service can enable tools after a successful round trip.
   */
  tools: boolean;
};

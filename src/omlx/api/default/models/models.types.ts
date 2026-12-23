/**
 * Identity shared by the catalog and the detailed inventory.
 */
type ModelIdentity = {
  /**
   * Model ID as returned by oMLX.
   */
  id: string;
  /**
   * Category used to determine chat support.
   */
  model_type: string;
};

/**
 * Catalog entry exposed by the OpenAI-compatible API.
 */
type CatalogModel = ModelIdentity & {
  /**
   * Optional context length, validated separately from catalog membership.
   */
  max_model_len?: number | undefined;
};

/**
 * Model list visible to this credential.
 */
export type ModelList = {
  /**
   * Available catalog entries.
   */
  data: CatalogModel[];
};

/**
 * Residency and eligibility flags from the extended inventory.
 */
export type ModelStatus = ModelIdentity & {
  /**
   * Whether another model depends on this helper.
   */
  is_helper: boolean;
  /**
   * Whether the server hides this model from users.
   */
  is_hidden: boolean;
  /**
   * Whether a load is in progress.
   */
  is_loading: boolean;
  /**
   * Current memory residency.
   */
  loaded: boolean;
  /**
   * Context window configured for this model on the server, in tokens.
   */
  max_context_window?: number | undefined;
  /**
   * Configured output tokens, which the server may allow requests to override.
   */
  max_tokens?: number | undefined;
  /**
   * Name advertised by the public catalog in place of the canonical inventory ID.
   */
  model_alias?: string | undefined;
  /**
   * Native context capacity before server policy, in tokens.
   */
  model_context_length?: number | undefined;
  /**
   * Whether unloading is prohibited.
   */
  pinned: boolean;
  /**
   * Optional reasoning choices, validated separately from residency.
   */
  reasoning_levels?: string[] | undefined;
};

/**
 * Extended inventory returned by the model status endpoint.
 */
export type ModelInventory = {
  /**
   * Discovered models, including hidden models and helpers.
   */
  models: ModelStatus[];
};

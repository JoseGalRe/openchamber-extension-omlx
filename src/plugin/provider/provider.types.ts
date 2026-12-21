import type { Variant } from 'omlx/chat/chat.types.ts';

/**
 * Public adapter settings. The HTTP hook owns authentication.
 */
type AdapterSettings = {
  /**
   * Stored origin with the OpenAI-compatible API prefix.
   */
  baseURL: string;
};

/**
 * Automatic provider identity in OpenCode.
 */
type ProviderInfo = {
  /**
   * Make the provider available as soon as its catalog is present.
   */
  activation: 'enabled';
  /**
   * Stable automatic provider ID derived from the server ID.
   */
  id: string;
  /**
   * Picker label prefixed with oMLX and followed by the saved server name.
   */
  name: string;
  /**
   * OpenCode adapter module.
   */
  package: string;
  /**
   * Connection information safe to expose in provider metadata.
   */
  settings: AdapterSettings;
};

/**
 * Chat features supported by the current adapter.
 */
type Capabilities = {
  /**
   * Accepted prompt formats.
   */
  input: ['text', 'image'] | ['text'];
  /**
   * Generated response formats.
   */
  output: ['text'];
  /**
   * True after a successful streaming tool probe.
   */
  tools: boolean;
};

/**
 * Token budgets for a single model.
 */
type TokenLimits = {
  /**
   * Maximum combined prompt and output tokens.
   */
  context: number;
  /**
   * Maximum tokens allocated to the response.
   */
  output: number;
};

/**
 * Release metadata required by OpenCode.
 */
type ModelTime = {
  /**
   * Zero when oMLX supplies no release date.
   */
  released: number;
};

/**
 * Model selection supplied to the HTTP hook.
 */
type Selection = {
  /**
   * Catalog model identifier.
   */
  id: string;
  /**
   * Automatic provider that owns the catalog entry.
   */
  providerID: string;
};

/**
 * Model entry offered in OpenCode's picker.
 */
type ProviderModel = Selection & {
  /**
   * Explicit allowlisted generation defaults, before per-request variants.
   */
  body: Record<string, unknown>;
  /**
   * Input, output and tool support advertised to OpenCode.
   */
  capabilities: Capabilities;
  /**
   * Local inference has no configured price tiers.
   */
  cost: [];
  /**
   * Only eligible models enter this catalog.
   */
  enabled: true;
  /**
   * Token budgets used for chat requests.
   */
  limit: TokenLimits;
  /**
   * Upstream identifier sent to oMLX.
   */
  modelID: string;
  /**
   * Model label in the picker.
   */
  name: string;
  /**
   * Catalog availability is independent of residency.
   */
  status: 'active';
  /**
   * Release metadata used by the picker.
   */
  time: ModelTime;
  /**
   * Reasoning controls supported by this model.
   */
  variants: Variant[];
};

/**
 * OpenCode provider metadata safe to publish without the API key.
 */
export type Definition = {
  /**
   * Identity and endpoint settings supplied to OpenCode.
   */
  info: ProviderInfo;
  /**
   * Visible models and their reasoning variants.
   */
  models: ProviderModel[];
};

/**
 * Provider registry available during a transform.
 */
export type Editor = {
  /**
   * Registers a provider.
   *
   * @param input Credential-free provider definition.
   *
   * @example editor.add(provider)
   */
  add: (input: Definition) => void;
  /**
   * Existing registration, if present.
   *
   * @param id Provider identifier.
   *
   * @example editor.get(id)
   *
   * @returns Existing registration, if present.
   */
  get: (id: string) => unknown;
};

/**
 * OpenCode HTTP hook event for a single model request.
 */
export type HttpRequest = {
  /**
   * Model selected for the request.
   */
  model: Selection;
  /**
   * Outgoing chat request before authorization.
   */
  request: Request;
  /**
   * Response supplied by a hook that handled this request.
   */
  response?: Response;
};

/**
 * Integration identifiers reserved by existing OpenCode configuration.
 */
type IntegrationList = {
  /**
   * Only the ID is needed to detect a collision.
   */
  data: readonly Pick<ProviderInfo, 'id'>[];
};

/**
 * OpenCode integration access used to avoid replacing manual providers.
 */
type Integrations = {
  /**
   * Reads the current integrations.
   *
   * @example await ctx.integration.list()
   *
   * @returns The IDs reserved by configured integrations.
   */
  list: () => Promise<IntegrationList>;
  /**
   * Registers a callback for integration changes.
   *
   * @param edit Invalidates the cached list.
   *
   * @example await ctx.integration.transform(invalidate)
   *
   * @returns The host's registration result.
   */
  transform: (edit: () => void) => Promise<unknown>;
};

/**
 * Provider registration and catalog refresh operations.
 */
type Providers = {
  /**
   * Rebuilds the picker after the catalog changes.
   *
   * @example await ctx.provider.reload()
   *
   * @returns A promise that settles after the rebuild.
   */
  reload: () => Promise<void>;
  /**
   * Registers the local catalog transform.
   *
   * @param edit Adds eligible providers using the host editor.
   *
   * @example await ctx.provider.transform(register)
   *
   * @returns The host's registration result.
   */
  transform: (edit: Transform) => Promise<unknown>;
};

/**
 * Session events consumed by the provider plugin.
 */
type Session = {
  /**
   * Registers the authenticated chat transport.
   *
   * @param name HTTP request event.
   * @param handle Callback that handles matching requests.
   *
   * @example await ctx.session.hook('http.request', handle)
   *
   * @returns The host's registration result.
   */
  hook: (name: 'http.request', handle: Hook) => Promise<unknown>;
};

/**
 * Subset of the OpenCode V2 promise plugin context used here.
 */
export type Context = {
  /**
   * Configured integrations whose IDs must remain reserved.
   */
  integration: Integrations;
  /**
   * Provider registry and refresh operations.
   */
  provider: Providers;
  /**
   * Request hooks for this OpenCode session.
   */
  session: Session;
};

/**
 * Entry contract loaded by OpenCode.
 */
export type Plugin = {
  /**
   * Stable identifier within the owning catalog.
   */
  id: string;
  /**
   * Registers provider transforms, the HTTP hook and catalog polling.
   *
   * @param context OpenCode host context.
   *
   * @example plugin.setup(context)
   *
   * @returns Cleanup for registered catalog polling.
   */
  setup: (context: Context) => Promise<() => void>;
};

/**
 * Callback used to replay the provider registry.
 */
export type Transform = (editor: Editor) => void;

/**
 * Transport hook installed by the provider.
 */
export type Hook = (event: HttpRequest) => Promise<void>;

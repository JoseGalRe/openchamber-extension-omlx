/**
 * Visible chat model stored in the local provider catalog.
 */
export type ChatModel = {
  /**
   * Maximum context length in tokens.
   */
  context?: number | undefined;
  /**
   * Model identifier accepted by oMLX.
   */
  id: string;
  /**
   * Both catalog endpoints report a vision-language model.
   */
  images?: boolean | undefined;
  /**
   * Reasoning modes advertised by oMLX.
   */
  reasoningLevels?: string[] | undefined;
};

/**
 * Template arguments understood by models that expose an on/off switch.
 */
type ThinkingOptions = {
  /**
   * Whether to enable the model's reasoning template.
   */
  enable_thinking: boolean;
};

/**
 * Optional OpenAI-compatible request fields for a non-default variant.
 */
type VariantBody = {
  /**
   * Explicit template switch, omitted for models without one.
   */
  chat_template_kwargs?: null | ThinkingOptions;
  /**
   * Named effort advertised by the model.
   */
  reasoning_effort?: null | string;
};

/**
 * Selectable reasoning mode and optional request overrides.
 */
export type Variant = {
  /**
   * Provider request overrides. Auto leaves the body unchanged.
   */
  body?: VariantBody;
  /**
   * Stable identifier within the owning catalog.
   */
  id: string;
};

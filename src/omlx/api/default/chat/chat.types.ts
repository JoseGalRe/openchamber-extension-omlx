/**
 * Fields used from the OpenAPI Message schema.
 */
type Message = {
  /**
   * Text or structured message parts.
   */
  content?: null | Record<string, unknown>[] | string | undefined;
  /**
   * Participant role supplied by the chat adapter.
   */
  role: string;
};

/**
 * Projection of ChatCompletionRequest used by the OpenCode adapter and loopback fixture.
 */
export type ChatCompletionRequest = {
  /**
   * Model-specific template arguments, including the thinking switch.
   */
  chat_template_kwargs?: null | Record<string, unknown> | undefined;
  /**
   * Conversation in prompt order.
   */
  messages: Message[];
  /**
   * Upstream model identifier.
   */
  model: string;
  /**
   * Named effort or numeric budget.
   */
  reasoning_effort?: null | number | string | undefined;
  /**
   * Whether to return a stream of server-sent events.
   */
  stream?: boolean | undefined;
};

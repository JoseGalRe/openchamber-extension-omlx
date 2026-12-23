import type { ChatProps } from '../chat/chat.types.ts';

/**
 * Server scope within the selected model's dialog.
 */
export type PolicyProps = Pick<ChatProps, 'busy' | 'canApply' | 'policy' | 'server'> & {
  /**
   * Whether the user is viewing the server tab.
   */
  active: boolean;
  /**
   * Canonical model ID, independent of its API alias.
   */
  id: string;
};

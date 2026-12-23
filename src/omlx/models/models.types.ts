import type { ChatModel } from '../chat/chat.types.ts';
import type { ChatSettings } from '../generation/generation.types.ts';
import type { PROBLEMS } from './models.ts';

/**
 * Public problem codes translated by the frame.
 */
export type Problem = typeof PROBLEMS[number];

/**
 * Inventory flags and chat capabilities of one model.
 */
export type Model = ChatModel & {
  /**
   * Whether the model can be targeted safely.
   */
  actionable: boolean;
  /**
   * Whether both inventories permit chat.
   */
  chat: boolean;
  /**
   * Hidden by oMLX, with recovery subject to a fresh administrative check.
   */
  hidden?: 'restorable' | 'restricted' | undefined;
  /**
   * Whether the model is resident.
   */
  loaded: boolean;
  /**
   * Whether the model is loading.
   */
  loading: boolean;
  /**
   * Native model capacity in tokens, independent of the server context window.
   */
  nativeContext?: number | undefined;
  /**
   * Server output setting in tokens, for reference when editing local limits.
   */
  output?: number | undefined;
  /**
   * Whether the model is protected from unloading.
   */
  pinned: boolean;
  /**
   * Local settings for this eligible model, if previously edited.
   */
  settings?: ChatSettings | undefined;
};

/**
 * Requested residency change tied to the observed origin.
 */
export type Command = {
  /**
   * Residency transition to perform.
   */
  action: 'load' | 'unload';
  /**
   * Target model ID.
   */
  id: string;
  /**
   * Normalized server origin without an API path.
   */
  origin: string;
};

/**
 * Last operation accepted for a server, including its reconciliation status.
 */
export type Job = {
  /**
   * Original requested action.
   */
  command: Command;
  /**
   * Public failure code, when available.
   */
  error: null | Problem;
  /**
   * Identifier assigned when the operation was accepted.
   */
  jobId: string;
  /**
   * Current operation state.
   */
  status: 'done' | 'failed' | 'pending';
};

/**
 * One inspection of the server and its independently available inventories.
 */
export type Snapshot = {
  /**
   * Number of active requests.
   */
  active: null | number;
  /**
   * Failure reading the chat model list.
   */
  catalogError: null | Problem;
  /**
   * Default model ID reported by oMLX.
   */
  defaultModel: null | string;
  /**
   * Failure reading model residency.
   */
  inventoryError: null | Problem;
  /**
   * Latest operation for this revision, if any.
   */
  job: Job | null;
  /**
   * Model pool ceiling in bytes.
   */
  limit: number;
  /**
   * Number of resident models.
   */
  loaded: number;
  /**
   * Memory used by the model pool in bytes.
   */
  memory: number;
  /**
   * Models reported by this source.
   */
  models: Model[];
  /**
   * Normalized server origin without an API path.
   */
  origin: string;
  /**
   * Failure reading server statistics.
   */
  statusError: null | Problem;
  /**
   * Number of models in the inventory.
   */
  total: number;
  /**
   * Server version when available.
   */
  version: null | string;
};

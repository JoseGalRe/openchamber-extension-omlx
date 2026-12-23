import { array, boolean, maxLength, object, optional, refine, string, catch as withFallback } from 'zod/mini';

import { modelId } from 'omlx/api/fields/fields.ts';
import { contextSize, isSimpleId, reasoningLevels } from 'omlx/chat/chat.ts';

import type { ModelInventory, ModelList } from './models.types.ts';
import type { GetEndpoint } from 'omlx/api/api.types.ts';
import type { Command } from 'omlx/models/models.types.ts';

const identity = { id: modelId, model_type: string() };

// Unsupported chat metadata must not hide an otherwise valid model or its residency.
const catalogModel = object({
  ...identity,
  max_model_len: withFallback(optional(contextSize), undefined),
});

export const listModels: GetEndpoint<ModelList> = {
  path: '/v1/models',
  requiresKey: true,
  schema: object({
    data: array(catalogModel),
  }),
};

export const listModelsStatus: GetEndpoint<ModelInventory> = {
  path: '/v1/models/status',
  requiresKey: true,
  schema: object({
    models: array(object({
      ...identity,
      is_helper: boolean(),
      is_hidden: boolean(),
      is_loading: boolean(),
      loaded: boolean(),
      max_context_window: withFallback(optional(contextSize), undefined),
      max_tokens: withFallback(optional(contextSize), undefined),
      model_alias: optional(modelId),
      model_context_length: withFallback(optional(contextSize), undefined),
      pinned: boolean(),
      reasoning_levels: withFallback(optional(reasoningLevels), undefined),
    })).check(maxLength(5000)),
  }),
};

const target = modelId.check(refine(isSimpleId));

/**
 * Builds a public model operation path from a single validated path segment.
 *
 * @param id Model ID from the inventory.
 * @param action Residency operation selected by the API.
 *
 * @returns The POST path, or null for an unsafe model ID.
 */
export function modelPath(id: string, action: Command['action']): null | string {
  return target.safeParse(id).success ? `/v1/models/${encodeURIComponent(id)}/${action}` : null;
}

import * as z from 'zod/mini';

import { count, modelId } from 'omlx/api/fields/fields.ts';
import { contextSize } from 'omlx/chat/chat.ts';
import { GENERATION_KEYS } from 'omlx/policy/policy.ts';
import { generation, profileName } from 'omlx/profiles/profiles.ts';
import { reasoning, REASONING_KEYS } from 'omlx/reasoning/reasoning.ts';

import { projectSettings } from '../profiles/profiles.ts';

import type { PolicyInventory } from './policy.types.ts';
import type { GetEndpoint } from 'omlx/api/api.types.ts';
import type { Policy, PolicyChange } from 'omlx/policy/policy.types.ts';

const decoding = z.object({
  dflash_block_size: z.nullish(z.int()),
  dflash_draft_model: z.nullish(z.string()),
  dflash_draft_quant_enabled: z.nullish(z.boolean()),
  dflash_draft_quant_group_size: z.nullish(z.int()),
  dflash_draft_quant_weight_bits: z.nullish(z.int()),
  dflash_enabled: z.nullish(z.boolean()),
  dflash_verify_mode: z.nullish(z.string()),
  lora_adapter: z.nullish(z.string()),
  moe_expert_offload_enabled: z.nullish(z.boolean()),
  mtp_enabled: z.nullish(z.boolean()),
  vlm_mtp_enabled: z.nullish(z.boolean()),
});

const wireKey = (key: typeof GENERATION_KEYS[number]) => key === 'context' ? 'max_context_window' : key;

const reasoningFields = {
  budget: 'thinking_budget_tokens',
  cache: 'cache_reasoning_output',
  enabled: 'enable_thinking',
  history: 'preserve_thinking',
  limited: 'thinking_budget_enabled',
  tools: 'max_tool_result_tokens',
} as const;

const editable = new Set<string>([...GENERATION_KEYS.map((key) => wireKey(key)), ...Object.values(reasoningFields)]);
const identity = new Set(['active_profile_name', 'is_default', 'is_hidden', 'is_pinned', 'model_alias', 'ttl_seconds']);

// oMLX 0.8.8 serializes inactive defaults too, including in benchmark recipes.
const defaults = new Map<string, boolean | number | string>(Object.entries({
  a8_prefill_min_tokens: 128,
  activation_fp16_enabled: false,
  deepseek_v41_engram_ssd_offload: false,
  dflash_enabled: false,
  embedding_audio_enabled: false,
  force_sampling: false,
  guided_grammar_enabled: false,
  hy4_engram_ssd_offload: false,
  is_favorite: false,
  loopcd_enabled: false,
  loopcd_skip_thinking: false,
  moe_expert_offload_enabled: false,
  moe_expert_offload_resident_fraction: 0.25,
  mtp_enabled: false,
  qwen4_ple_ssd_offload: false,
  qwen35_ane_prefill_attn_q_gate: false,
  qwen35_ane_prefill_causal_pipeline: false,
  qwen35_ane_prefill_cpu_down_fraction: 0,
  qwen35_ane_prefill_cpu_enabled: false,
  qwen35_ane_prefill_cpu_fraction: 0.135,
  qwen35_ane_prefill_cpu_gdn_fraction: 0,
  qwen35_ane_prefill_cpu_shared_resource: true,
  qwen35_ane_prefill_cpu_threads: 8,
  qwen35_ane_prefill_dual_ane: true,
  qwen35_ane_prefill_enabled: false,
  qwen35_ane_prefill_fused_down: false,
  qwen35_ane_prefill_gdn: true,
  qwen35_ane_prefill_gdn_fraction: 0.5,
  qwen35_ane_prefill_gdn_max_layers: 48,
  qwen35_ane_prefill_max_layers: 64,
  qwen35_ane_prefill_sequence_length: 2048,
  qwen35_ane_prefill_shared_fraction: 1,
  qwen35_ane_prefill_tail_padding_min_tokens: 0,
  skip_vision_encoder: false,
  specprefill_enabled: false,
  trust_remote_code: false,
  turboquant_kv_bits: 4,
  turboquant_kv_enabled: false,
  turboquant_kv_scheme: 'turboquant',
  turboquant_skip_last: true,
  vlm_mtp_enabled: false,
}));

const metadata = new Set(['description', 'display_name', 'is_favorite']);

function replacementBlock(raw: Record<string, unknown>) {
  const unknown = Object.keys(raw).filter((key) => raw[key] !== null && raw[key] !== defaults.get(key)
    && !identity.has(key) && !editable.has(key));

  if (unknown.some((key) => !metadata.has(key))) {
    return 'all' as const;
  }

  return unknown.length > 0 ? 'reset' as const : undefined;
}

/**
 * Read only values the panel can review, rejecting unfamiliar or active engine controls.
 *
 * @param raw Decoded settings from a recipe or recommended sampling configuration.
 *
 * @returns Public overrides, or null if the replacement cannot be represented.
 */
export function projectOverrides(raw: Record<string, unknown>): null | Pick<Policy, 'generation' | 'reasoning'> {
  const keys = Object.keys(raw);

  return keys.some((key) => !editable.has(key) && defaults.get(key) !== raw[key])
    ? null
    : { generation: readGeneration(raw), reasoning: readReasoning(raw) };
}

function readReasoning(raw: Record<string, unknown>) {
  const overrides = REASONING_KEYS.map((key) => [key, raw[reasoningFields[key]]] as const)
    .filter(([key, value]) => value !== null && value !== undefined && (key !== 'limited' || value !== false));

  return overrides.length > 0 ? reasoning.safeParse(Object.fromEntries(overrides)).data ?? null : undefined;
}

function readGeneration(raw: Record<string, unknown>) {
  const overrides = GENERATION_KEYS.map((key) => [key, raw[wireKey(key)]] as const)
    .filter(([, value]) => value !== null && value !== undefined);

  return overrides.length > 0 ? generation.safeParse(Object.fromEntries(overrides)).data ?? null : undefined;
}

const settings = z.pipe(z.looseObject({
  active_profile_name: z.nullish(profileName),
  is_default: z.optional(z.boolean()),
  is_pinned: z.optional(z.boolean()),
  model_alias: z.nullish(modelId),
  ttl_seconds: z.nullish(count),
}), z.transform((raw) => {
  const { restricted, settings: sampling } = projectSettings(raw, true);

  return {
    active_profile_name: raw.active_profile_name,
    decoding: decoding.safeParse(raw).data,
    generation: readGeneration(raw),
    is_default: raw.is_default,
    is_pinned: raw.is_pinned,
    model_alias: raw.model_alias,
    reasoning: readReasoning(raw),
    replacementBlock: replacementBlock(raw),
    restricted,
    sampling,
    ttl_seconds: raw.ttl_seconds,
  };
}));

const model = z.pipe(z.object({
  dflash_compatible: z.optional(z.boolean()),
  drafter_error: z.nullish(z.string()),
  id: modelId,
  is_default: z.boolean(),
  is_dflash_draft: z.optional(z.boolean()),
  is_helper: z.optional(z.boolean()),
  is_hidden: z.optional(z.boolean()),
  is_loading: z.boolean(),
  loaded: z.boolean(),
  model_context_length: z.nullish(contextSize),
  model_path: z.optional(z.string()),
  model_type: z.string(),
  pinned: z.boolean(),
  preserve_thinking_default: z.nullish(z.boolean()),
  settings: z.optional(settings),
  thinking_default: z.nullish(z.boolean()),
}), z.transform(({ drafter_error, model_path, ...row }) => ({
  ...row,
  failed: Boolean(drafter_error),
  path: row.is_dflash_draft ? model_path : undefined,
})));

/**
 * Service-only inventory retaining paths solely for draft resolution.
 */
export const inventory: z.ZodMiniType<PolicyInventory> = z.object({ models: z.array(model).check(z.maxLength(5000)) });

/**
 * Administrative read used only while inspecting or changing server preferences.
 */
export const listPolicies: GetEndpoint<PolicyInventory> = {
  path: '/admin/api/models',
  requiresKey: true,
  schema: inventory,
};

const benchmark = z.object({ running: z.boolean() });
const queue = z.pipe(
  z.extend(benchmark, { queue: z.array(z.unknown()) }),
  z.transform((state) => state.running || state.queue.length > 0),
);

/**
 * Check queued as well as running benchmarks before writing a policy.
 */
export const benchmarks: GetEndpoint<boolean>[] = [
  {
    path: '/admin/api/bench/active',
    requiresKey: true,
    schema: queue,
  },
  {
    path: '/admin/api/bench/accuracy/queue/status',
    requiresKey: true,
    schema: queue,
  },
  {
    path: '/admin/api/bench/context/active',
    requiresKey: true,
    schema: z.pipe(benchmark, z.transform((state) => state.running)),
  },
];

/**
 * Serialize only changed fields. oMLX treats the presence of some settings as a request to reload.
 *
 * @param change Reviewed edit for a single model.
 *
 * @returns Partial settings body with explicit nulls for resets.
 */
export function policyBody(change: PolicyChange): string {
  const { after, before } = change;

  const overrides = GENERATION_KEYS.filter((key) => before.generation?.[key] !== after.generation?.[key])
    .map((key) => [wireKey(key), after.generation?.[key] ?? null]);

  const thinking = REASONING_KEYS.filter((key) => before.reasoning?.[key] !== after.reasoning?.[key])
    .map((key) => [reasoningFields[key], after.reasoning?.[key] ?? (key === 'limited' ? false : null)]);

  return JSON.stringify({
    ...Object.fromEntries(overrides),
    ...Object.fromEntries(thinking),
    is_default: after.defaultModel === before.defaultModel ? undefined : after.defaultModel === after.id,
    is_hidden: before.hidden === after.hidden ? undefined : Boolean(after.hidden),
    is_pinned: after.pinned === before.pinned ? undefined : after.pinned,
    model_alias: after.alias === before.alias ? undefined : after.alias,
    ttl_seconds: after.ttl === before.ttl ? undefined : after.ttl,
  });
}

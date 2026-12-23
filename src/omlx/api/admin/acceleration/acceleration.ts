import { createHash } from 'node:crypto';

import * as z from 'zod/mini';

import { isSameTuning, tuning } from 'omlx/acceleration/acceleration.ts';
import { isSimpleId } from 'omlx/chat/chat.ts';

import type { PolicyModel } from '../policy/policy.types.ts';
import type { Acceleration } from 'omlx/acceleration/acceleration.types.ts';
import type { Policy, TuningChange } from 'omlx/policy/policy.types.ts';

/**
 * Resolve selectable hidden checkpoints and redact private paths from the review.
 *
 * @param item Selected chat model.
 * @param models Fresh administrative inventory.
 * @param paths Operation-local map used only for building the upstream request.
 *
 * @returns Public review data, or undefined on servers without DFlash support.
 */
export function resolveAcceleration(
  item: PolicyModel,
  models: PolicyModel[],
  paths: Map<string, string>,
): Acceleration | undefined {
  if (item.dflash_compatible === undefined || (item.settings && !item.settings.decoding)) {
    return undefined;
  }

  const raw = item.settings?.decoding ?? {};
  const drafts = models.filter((model) => model.is_dflash_draft && model.is_hidden && model.id !== item.id
    && isSimpleId(model.id) && model.path?.startsWith('/') && !model.is_loading);

  let draft: null | string = null;

  for (const model of drafts) {
    const path = model.path;

    if (!path || models.some((other) => other !== model && (other.id === model.id || other.path === path))) {
      continue;
    }

    paths.set(model.id, path);

    if (raw.dflash_draft_model === path || raw.dflash_draft_model === model.id) {
      draft = model.id;
    }
  }

  const values = tuning.safeParse({
    block: raw.dflash_block_size ?? null,
    draft,
    enabled: raw.dflash_enabled ?? false,
    group: raw.dflash_draft_quant_group_size ?? 64,
    quant: raw.dflash_draft_quant_enabled === false ? 0 : raw.dflash_draft_quant_weight_bits ?? 4,
    verify: raw.dflash_verify_mode ?? null,
  }).data;

  if (!values) {
    return undefined;
  }

  const blocked = raw.mtp_enabled || raw.vlm_mtp_enabled || raw.moe_expert_offload_enabled || raw.lora_adapter;
  const snapshot = JSON.stringify([raw, [...paths]]);

  let issue: Acceleration['issue'] = null;

  if (!item.dflash_compatible) {
    issue = 'incompatible';
  } else if (blocked) {
    issue = 'conflict';
  } else if (!draft && raw.dflash_draft_model) {
    issue = 'unresolved';
  }

  return {
    choices: paths.keys().toArray(),
    failed: Boolean(item.failed),
    issue,
    revision: createHash('sha256').update(snapshot).digest('hex'),
    tuning: values,
  };
}

/**
 * Serialize only changed fields. Even a redundant DFlash field can cause an unload.
 *
 * @param change Reviewed DFlash operation.
 * @param paths Hidden checkpoints resolved during the preflight read.
 *
 * @returns A partial settings body, or null if the chosen checkpoint is unavailable.
 */
export function accelerationBody(change: TuningChange, paths: Map<string, string>): null | string {
  const before = change.before.acceleration?.tuning;
  const next = change.tuning;
  const path = next.draft === null ? null : paths.get(next.draft);

  if (!before || path === undefined) {
    return null;
  }

  return JSON.stringify({
    dflash_block_size: before.block === next.block ? undefined : next.block,
    dflash_draft_model: before.draft === next.draft ? undefined : path,
    dflash_draft_quant_enabled: before.quant === next.quant ? undefined : next.quant !== 0,
    dflash_draft_quant_group_size: before.group === next.group ? undefined : next.group,
    dflash_draft_quant_weight_bits: before.quant !== next.quant && next.quant ? next.quant : undefined,
    dflash_enabled: before.enabled === next.enabled ? undefined : next.enabled,
    dflash_verify_mode: before.verify === next.verify ? undefined : next.verify,
  });
}

const receipt = z.object({
  auto_reloaded: z.boolean(),
  auto_unloaded: z.boolean(),
  model_id: z.string(),
  reload_deferred: z.literal(false),
  requires_reload: z.boolean(),
  success: z.literal(true),
});

/**
 * A pinned engine can remain loaded even when a reload was deferred or failed.
 *
 * @param before Model state before the edit.
 * @param response Untrusted settings response.
 *
 * @returns Whether oMLX confirmed the complete expected transition.
 */
export function isReloadConfirmed(before: Policy, response: unknown): boolean {
  const data = receipt.safeParse(response).data;

  return Boolean(data && data.model_id === before.id && data.requires_reload === before.loaded
    && data.auto_unloaded === before.loaded && data.auto_reloaded === (before.loaded && before.pinned));
}

/**
 * Check persisted tuning and residency without treating a loaded engine as proof of acceleration.
 *
 * @param change Reviewed operation.
 * @param after Independent administrative read.
 * @param confirmed Whether the write response confirmed the reload.
 *
 * @returns Whether the new state and any required reload were observed.
 */
export function isTuningVerified(change: TuningChange, after: Policy, confirmed: boolean): boolean {
  const { before } = change;

  return Boolean(after.acceleration && !after.acceleration.issue && after.pinned === before.pinned
    && after.loaded === (before.loaded && before.pinned) && (!after.loaded || (confirmed && !after.acceleration.failed))
    && isSameTuning(after.acceleration.tuning, change.tuning));
}

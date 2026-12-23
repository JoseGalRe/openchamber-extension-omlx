import { assert, expect, it } from 'vite-plus/test';

import { inventory } from '../policy/policy.ts';

import { accelerationBody, isReloadConfirmed, resolveAcceleration } from './acceleration.ts';

const target = {
  dflash_compatible: true,
  id: 'alpha',
  is_default: true,
  is_loading: false,
  loaded: true,
  model_type: 'llm',
  pinned: false,
};
const helper = { ...target, id: 'draft', is_dflash_draft: true, is_hidden: true, model_path: '/private/draft' };
const before = { alias: null, defaultModel: 'alpha', id: 'alpha', loaded: true, pinned: false, ttl: null };

function resolve(settings: Record<string, unknown>) {
  const { models } = inventory.parse({ models: [{ ...target, settings }, helper] });
  const [first] = models;

  assert.isDefined(first);

  return resolveAcceleration(first, models, new Map());
}

it('limits choices to identifiable hidden drafts and blocks conflicts and unrepresentable settings', () => {
  const { models } = inventory.parse({
    models: [target, helper, { ...helper, id: 'other' }, { ...helper, id: 'visible', is_hidden: false }],
  });

  expect(resolveAcceleration(target, models, new Map())?.choices).toEqual([]);
  expect(resolveAcceleration({ ...target, dflash_compatible: false }, [], new Map())?.issue).toBe('incompatible');
  expect(resolve({ dflash_draft_model: 'missing' })?.issue).toBe('unresolved');
  expect(resolve({ mtp_enabled: true })?.issue).toBe('conflict');
  expect(resolve({ dflash_block_size: 16 })).toBeUndefined();
  expect(resolve({ dflash_enabled: 'yes' })).toBeUndefined();

  expect(resolve({ dflash_draft_model: 'draft', dflash_draft_quant_enabled: false })?.tuning)
    .toMatchObject({ draft: 'draft', quant: 0 });
});

it('sends only reviewed settings and requires a matching private path when assigning a draft', () => {
  const acceleration = resolve({});

  assert.isDefined(acceleration);

  const initial = { ...before, acceleration };
  const tuning = { block: 4, draft: 'draft', enabled: true, group: 128, quant: 8, verify: 'adaptive' } as const;
  const change = { before: initial, tuning };
  const paths = new Map([['draft', helper.model_path]]);

  expect(accelerationBody(change, new Map())).toBeNull();

  expect(JSON.parse(accelerationBody(change, paths) ?? '')).toEqual({
    dflash_block_size: 4,
    dflash_draft_model: helper.model_path,
    dflash_draft_quant_enabled: true,
    dflash_draft_quant_group_size: 128,
    dflash_draft_quant_weight_bits: 8,
    dflash_enabled: true,
    dflash_verify_mode: 'adaptive',
  });

  const disabled = { before: initial, tuning: { ...acceleration.tuning, quant: 0 } } as const;

  expect(accelerationBody(disabled, paths)).toBe('{"dflash_draft_quant_enabled":false}');
});

it('rejects deferred, mismatched and incomplete reload responses', () => {
  const receipt = {
    auto_reloaded: false,
    auto_unloaded: true,
    model_id: 'alpha',
    reload_deferred: false,
    requires_reload: true,
    success: true,
  };

  expect(isReloadConfirmed(before, receipt)).toBe(true);
  expect(isReloadConfirmed(before, { ...receipt, reload_deferred: true })).toBe(false);
  expect(isReloadConfirmed(before, { ...receipt, model_id: 'beta' })).toBe(false);
  expect(isReloadConfirmed({ ...before, pinned: true }, receipt)).toBe(false);
});

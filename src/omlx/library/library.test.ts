import { expect, it } from 'vite-plus/test';

import { isActive, libraryRequest, taskKey, transfer } from './library.ts';

const target = { hub: 'hf', repo: 'studio/demo' };

it('accepts only explicit operations, repository identities and reviewed file fingerprints', () => {
  expect(libraryRequest.safeParse({ detail: target }).success).toBe(true);

  for (const input of [
    { detail: { ...target, repo: 'studio/../demo' } },
    { detail: { ...target, repo: 'studio/..' } },
    { download: { ...target, files: ['anything'], revision: 'a'.repeat(64) } },
    { remove: { id: '../demo', revision: 'a'.repeat(64) } },
    { task: { ...target, action: 'retry', id: 'demo?next' } },
    { rediscover: true, tasks: true },
  ]) {
    expect(libraryRequest.safeParse(input).success).toBe(false);
  }
});

it('identifies active transfers even before the size is known', () => {
  const task = transfer.parse({ ...target, id: 'one', progress: 0, received: 0, speed: 0, status: 'pending', total: 0 });

  expect(isActive(task)).toBe(true);
  expect(taskKey(task)).not.toBe(taskKey({ ...task, hub: 'ms' }));
  expect(isActive({ ...task, status: 'downloading' })).toBe(true);
  expect(isActive({ ...task, status: 'failed' })).toBe(false);
});

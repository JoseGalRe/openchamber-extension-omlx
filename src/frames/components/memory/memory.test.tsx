import { expect, it } from 'vite-plus/test';

import { idleSnapshot } from 'frames/testing/frame/frame.tsx';
import { getByRole, mountView } from 'frames/testing/testing.ts';

import { Memory } from './memory.tsx';

it('keeps the same accessible percentage when compact mode shows binary memory sizes', () => {
  const snapshot = idleSnapshot();

  snapshot.memory = 3 * 2 ** 29;

  const { dispose, root } = mountView(() => <Memory compact view={snapshot} />);

  expect(root.textContent).toContain('1.5 GiB / 4.0 GiB');
  expect(getByRole(root, 'progressbar', 'Model memory').getAttribute('aria-valuenow')).toBe('38');

  dispose();
});

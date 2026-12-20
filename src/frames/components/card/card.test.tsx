import { expect, it, vi } from 'vite-plus/test';

import { getByRole, mountView } from 'frames/testing/testing.ts';

import { Card } from './card.tsx';

it.each(['', 'extra'])('keeps child controls interactive with class "%s"', (extra) => {
  const onClick = vi.fn<() => void>();

  const { dispose, root } = mountView(() => (
    <Card class={extra}>
      <button onClick={onClick} type="button">Details</button>
    </Card>
  ));

  getByRole(root, 'button', 'Details').click();
  expect(onClick).toHaveBeenCalledTimes(1);

  dispose();
});

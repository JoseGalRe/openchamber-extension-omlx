import { createSignal } from 'solid-js';
import { expect, it } from 'vite-plus/test';

import { flush, getByRole, mountView, queryAllByRole } from 'frames/testing/testing.ts';

import { createPagination, Pagination } from './pagination.tsx';

it('keeps the page during a refresh and clamps it when rows disappear', async () => {
  const [count, setCount] = createSignal<number | undefined>(11);

  function view() {
    const pagination = createPagination(count);

    return <Pagination label="Models" pagination={pagination} />;
  }

  const { dispose, root } = mountView(view);

  await flush();

  getByRole(root, 'button', 'Next').click();

  await flush();

  getByRole(root, 'button', 'Next').click();

  await flush();

  expect(getByRole(root, 'status').textContent).toBe('Page 3 of 3');
  expect(getByRole(root, 'button', 'Next')).toHaveProperty('disabled', true);
  setCount(undefined);

  await flush();

  setCount(10);

  await flush();

  expect(getByRole(root, 'status').textContent).toBe('Page 2 of 2');
  getByRole(root, 'button', 'Previous').click();

  await flush();

  expect(getByRole(root, 'button', 'Previous')).toHaveProperty('disabled', true);
  setCount(5);

  await flush();

  expect(queryAllByRole(root, 'button')).toHaveLength(0);

  dispose();
});

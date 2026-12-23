import { expect, it, vi } from 'vite-plus/test';

import { getByLabelText, getByRole, mountView, typeInto } from 'frames/testing/testing.ts';

import { NumberField } from './number-field.tsx';

it('distinguishes explicit zero from an inherited numeric setting', async () => {
  const onChange = vi.fn<(value: number | undefined) => void>();

  const { dispose, root } = mountView(() => (
    <NumberField
      disabled={false}
      id="example"
      label="Temperature"
      max={2}
      min={0}
      onChange={onChange}
      slider
      step={0.01}
      value={0.2}
    />
  ));

  await typeInto(getByLabelText(root, 'Adjust Temperature'), '0');

  expect(onChange).toHaveBeenLastCalledWith(0);

  await typeInto(getByLabelText(root, 'Temperature'), '0.125');

  expect(onChange).toHaveBeenLastCalledWith(0.125);
  getByRole(root, 'button', 'Inherit Temperature').click();
  expect(onChange).toHaveBeenLastCalledWith(undefined);

  dispose();
});

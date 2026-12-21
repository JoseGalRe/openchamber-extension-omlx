import { expect, it } from 'vite-plus/test';

import { chatVariants, pluginProviderId } from './chat.ts';

it('deduplicates reasoning choices and enables thinking only for switchable models', () => {
  expect(chatVariants(['auto'])).toEqual([]);

  expect(chatVariants(['low', 'off', 'low', 'auto'])).toEqual([
    { body: { chat_template_kwargs: { enable_thinking: false } }, id: 'off' },
    { id: 'auto' },
    { body: { chat_template_kwargs: { enable_thinking: true }, reasoning_effort: 'low' }, id: 'low' },
  ]);

  expect(chatVariants(['low'])).toEqual([{ id: 'auto' }, { body: { reasoning_effort: 'low' }, id: 'low' }]);
});

it('preserves the first provider identifier and namespaces additional servers', () => {
  expect(pluginProviderId(1)).toBe('openchamber-omlx');
  expect(pluginProviderId(7)).toBe('openchamber-omlx-7');
});

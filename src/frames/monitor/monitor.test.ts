import { expect, it, vi } from 'vite-plus/test';

import { setup } from '../testing/frame/frame.tsx';

it('pauses when hidden, retries transient activity failures and stops after authorization failures', async () => {
  vi.useFakeTimers();

  const view = setup(false, true);
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  const bridge = vi.spyOn(view.host, 'serviceRequest');

  await vi.advanceTimersByTimeAsync(20);

  expect(view.state.polls).toBe(0);

  hidden.mockReturnValue(false);
  bridge.mockResolvedValueOnce({ body: '{"error":"unreachable"}', status: 502 });
  document.dispatchEvent(new Event('visibilitychange'));

  await vi.advanceTimersByTimeAsync(20);

  expect(view.root.textContent).toContain('Cannot reach');

  await vi.advanceTimersByTimeAsync(10_000);

  expect(view.state.polls).toBe(1);

  hidden.mockReturnValue(true);
  document.dispatchEvent(new Event('visibilitychange'));

  await vi.advanceTimersByTimeAsync(5000);

  expect(view.state.polls).toBe(1);

  hidden.mockReturnValue(false);
  bridge.mockResolvedValueOnce({ body: '{"error":"forbidden"}', status: 502 });
  document.dispatchEvent(new Event('visibilitychange'));

  await vi.advanceTimersByTimeAsync(11_000);

  expect(view.root.textContent).toContain('This key does not grant access');
  expect(view.state.polls).toBe(1);
});

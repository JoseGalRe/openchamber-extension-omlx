import { expect, it, vi } from 'vite-plus/test';

import { createJobs } from './jobs.ts';

it('releases a failed operation without disclosing the upstream exception', async () => {
  const jobs = createJobs();
  const input = { action: 'load', id: 'a', origin: 'https://example.test' } as const;

  jobs.start(input, () => Promise.reject(new Error('private')));
  await vi.waitFor(() => expect(jobs.current()).toMatchObject({ error: 'unknown', status: 'failed' }));
});

it('keeps the same operation beyond the frame deadline and releases the lock on failure', async () => {
  vi.useFakeTimers();

  try {
    const jobs = createJobs();

    const command = { action: 'load', id: 'alpha', origin: 'https://example.test' } as const;
    const pending = jobs.start(command, () => new Promise((resolve) => setTimeout(resolve, 30_000, 'forbidden')));

    await vi.advanceTimersByTimeAsync(21_000);
    expect(jobs.current()).toEqual(pending);
    expect(jobs.start(command, () => Promise.resolve(null))).toBeNull();
    await vi.advanceTimersByTimeAsync(9000);
    expect(jobs.current()).toMatchObject({ error: 'forbidden', jobId: pending?.jobId, status: 'failed' });
    expect(jobs.start(command, () => Promise.resolve(null))).toMatchObject({ status: 'pending' });
  } finally {
    vi.useRealTimers();
  }
});

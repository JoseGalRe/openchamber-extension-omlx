import { onTestFinished, vi } from 'vite-plus/test';

import { Panel } from 'frames/panel/panel.tsx';
import { StatusSection } from 'frames/status/status.tsx';
import { command } from 'omlx/models/models.ts';
import { serverInput, serverRef } from 'omlx/servers/servers.ts';

import { getByLabelText, mountView } from '../testing.ts';

import type { FrameView } from './frame.types.ts';
import type { SectionStorage } from 'frames/sections/sections.types.ts';
import type { Activity } from 'omlx/activity/activity.types.ts';
import type { Command, Snapshot } from 'omlx/models/models.types.ts';
import type { ServerInfo, ServerInput } from 'omlx/servers/servers.types.ts';
import type { GuestRequest, HostClient } from '@openchamber/sdk';

/**
 * Create an independent inventory for component and frame tests.
 *
 * @returns One idle server with a single model on disk.
 */
export function idleSnapshot(): Snapshot {
  return {
    active: 0,
    catalogError: null,
    defaultModel: 'alpha',
    inventoryError: null,
    job: null,
    limit: 2 ** 32,
    loaded: 0,
    memory: 2 ** 30,
    models: [{ actionable: true, chat: true, id: 'alpha', loaded: false, loading: false, pinned: false }],
    origin: 'https://example.test',
    statusError: null,
    total: 1,
    version: '0.8.7',
  };
}

/**
 * Mount a frame with an isolated host, mutable service responses and automatic cleanup.
 *
 * @param empty Start with no saved servers.
 * @param status Mount Work Status instead of the panel.
 * @param storage Optional preferences for the panel.
 *
 * @returns The mounted view, its host and the service state for this test.
 */
export function setup(empty = false, status = false, storage?: SectionStorage): FrameView {
  const snapshot = idleSnapshot();
  const locale = vi.fn<(tag: string) => void>();
  const previousLanguage = document.documentElement.lang;

  const { origin } = snapshot;

  const commands: Command[] = [];
  const servers: ServerInfo[] = empty ? [] : [{ hasKey: true, id: 1, name: 'Mac', origin, revision: 1 }];
  const saved: ServerInput[] = [];
  const state = { fail: false, first: Promise.resolve(), locale, polls: 0 };

  const activity: Activity = {
    active: 0,
    average: 45.8,
    cache: 76,
    detailError: null,
    limit: null,
    loaded: null,
    loading: 0,
    memory: null,
    models: [],
    prefill: 862,
    waiting: 0,
  };

  const host = {
    onDirectory: vi.fn<HostClient['onDirectory']>().mockReturnValue(vi.fn()),
    onItem: vi.fn<HostClient['onItem']>().mockReturnValue(vi.fn()),
    onLocale(receive: (language: string) => void) {
      locale.mockImplementation(receive);
      receive('en');

      return () => {
        locale.mockReset();
      };
    },
    onStatusControl: vi.fn<HostClient['onStatusControl']>().mockReturnValue(vi.fn()),
    openSurface: vi.fn<HostClient['openSurface']>().mockResolvedValue(undefined),
    async serviceRequest(request: GuestRequest) {
      if (state.fail) {
        throw new Error('offline');
      }

      if (request.path === '/servers') {
        return { body: JSON.stringify(servers), status: 200 };
      }

      if (servers.some((item) => request.path === `/servers/${item.id}/${item.revision}/activity`)) {
        state.polls++;

        return { body: JSON.stringify(activity), status: 200 };
      }

      if (request.path === '/servers/save') {
        const input = serverInput.parse(JSON.parse(request.body ?? ''));
        const id = input.target?.id ?? servers.length + 1;
        const index = servers.findIndex((item) => item.id === id);
        const hasKey = input.apiKey === undefined ? Boolean(servers[index]?.hasKey) : Boolean(input.apiKey);

        saved.push(input);

        servers[index === -1 ? servers.length : index] = {
          hasKey,
          id,
          name: input.name,
          origin: input.origin,
          revision: (input.target?.revision ?? 0) + 1,
        };

        return { body: JSON.stringify({ id, servers }), status: 200 };
      }

      if (request.path === '/servers/remove') {
        const { id } = serverRef.parse(JSON.parse(request.body ?? ''));

        servers.splice(servers.findIndex((item) => item.id === id), 1);

        return { body: JSON.stringify({ id, servers }), status: 200 };
      }

      if (request.path === '/servers/1/1/commands' && request.method === 'POST') {
        const input = command.parse(JSON.parse(request.body ?? ''));

        commands.push(input);
        snapshot.job = { command: input, error: null, jobId: 'test', status: 'pending' };

        return { body: JSON.stringify(snapshot.job), status: 202 };
      }

      const target = servers.find((item) => request.path === `/servers/${item.id}/${item.revision}/snapshot`);

      if (!target) {
        throw new Error('Unexpected route');
      }

      if (target.id === 1) {
        await state.first;
      }

      return { body: JSON.stringify({ ...snapshot, origin: target.origin }), status: 200 };
    },
    setHeight: vi.fn<HostClient['setHeight']>().mockResolvedValue(undefined),
    setStatusControls: vi.fn<HostClient['setStatusControls']>().mockResolvedValue(undefined),
  };

  const view = mountView(() => status
    ? <StatusSection host={host} storage={storage} />
    : <Panel host={host} storage={storage} />);

  onTestFinished(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllGlobals();

    view.dispose();

    view.root.remove();
    document.documentElement.lang = previousLanguage;
  });

  const field = getByLabelText.bind(null, view.root);

  function fill(label: string, value: string) {
    const input = field(label);

    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  return { ...view, activity, commands, field, fill, host, saved, servers, snapshot, state };
}

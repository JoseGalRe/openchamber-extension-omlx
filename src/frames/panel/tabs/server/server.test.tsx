import { assert, expect, it, vi } from 'vite-plus/test';

import { setup } from 'frames/testing/frame/frame.tsx';
import { flush, getByRole, queryAllByRole } from 'frames/testing/testing.ts';

it('shows connection diagnostics without offering manual chat setup', async () => {
  const view = setup();

  await flush();

  getByRole(view.root, 'tab', 'Server').click();

  await flush();

  expect(queryAllByRole(view.root, 'button', 'Configure chat')).toHaveLength(0);
  expect(view.root.textContent).toContain('Online');
  getByRole(view.root, 'button', 'Diagnostics').click();
  getByRole(view.root, 'button', 'Connection').click();

  await flush();

  getByRole(view.root, 'button', 'Connection').click();
  view.snapshot.defaultModel = null;
  view.snapshot.active = null;
  view.snapshot.statusError = 'forbidden';
  view.snapshot.models = [];

  const [server] = view.servers;

  assert.isDefined(server);
  server.origin = 'http://localhost:8765';
  server.revision++;
  getByRole(view.root, 'button', 'Refresh').click();

  await flush();

  expect(view.root.textContent).toContain('Limited');
  expect(view.root.textContent).toContain('HTTP');
  vi.spyOn(view.host, 'serviceRequest').mockResolvedValueOnce({ body: '[]', status: 502 });
  getByRole(view.root, 'button', 'Refresh').click();

  await flush();

  expect(view.root.textContent).toContain('Outcome unknown');
  expect(view.root.textContent).not.toContain('Online');
});

it('keeps limited diagnostics folded and shows a graph without inventing throughput', async () => {
  const view = setup();

  view.snapshot.statusError = 'forbidden';

  await flush();

  getByRole(view.root, 'tab', 'Server').click();

  await flush();

  expect(view.root.textContent).toContain('Limited');
  expect(getByRole(view.root, 'button', 'Diagnostics').getAttribute('aria-expanded')).toBe('false');
  getByRole(view.root, 'tab', 'Models').click();

  await flush();

  const graph = getByRole(view.root, 'group', 'Server output over the last 60 seconds');

  expect(graph.textContent).toContain('No data');
  expect(graph.textContent).not.toContain('0 tok/s');
});

import { expect, it, vi } from 'vite-plus/test';

import { setup } from 'frames/testing/frame/frame.tsx';
import { chooseOption, deferred, flush, getByRole, queryAllByRole, typeInto } from 'frames/testing/testing.ts';

import type { GuestRequestResult } from '@openchamber/sdk';

const repository = 'studio/demo-4bit';
const revision = 'a'.repeat(64);
const unit = 2 ** 30;

const match = { hub: 'hf', installed: false, params: 8e9, repo: repository, size: 4 * unit };
const variant = { label: repository, revision, size: 4 * unit };
const detail = { free: 8 * unit, hub: 'hf', repo: repository, size: 4 * unit, updates: [], variants: [variant] };
const task = {
  hub: 'hf',
  id: 'one',
  progress: 50,
  received: 2 * unit,
  repo: repository,
  speed: 2 ** 25,
  status: 'downloading',
  total: 4 * unit,
};

const model = { id: 'demo', name: 'demo', repo: repository, revision, size: unit, state: 'available' };
const disk = { checked: null, failed: 0, free: 6 * unit, models: [model], updates: [] };

function ok(value: unknown): GuestRequestResult {
  return { body: JSON.stringify(value), status: 200 };
}

async function start(first = ok({ matches: [match] })) {
  const view = setup();

  await flush();

  const { root } = view;
  const button = (name: string) => getByRole(root, 'button', name);
  const tab = (name: string) => getByRole(root, 'tab', name);
  const call = vi.spyOn(view.host, 'serviceRequest').mockResolvedValueOnce(first);

  tab('Library').click();

  await flush();

  return { ...view, button, call, tab };
}

it('uses the shared server header, searches with source-specific filters and resets to recommendations', async () => {
  const { button, call, field, root } = await start();

  expect(root.textContent).toContain('Mac');
  expect(root.textContent).toContain('Recommended for Mac');
  expect(queryAllByRole(root, 'radio')).toHaveLength(0);
  expect(root.textContent).toContain('8B');
  expect(root.textContent).toContain('4bit');
  expect(call.mock.calls[0]?.[0].path).toBe('/servers/1/1/library');

  await typeInto(field('Search models'), 'demo');
  await typeInto(field('Min size (GiB)'), '-1');

  button('Search').click();

  await flush();

  expect(root.textContent).toContain('ascending order');

  await typeInto(field('Min size (GiB)'), '1.5');
  await typeInto(field('Max size (GiB)'), '1');

  button('Search').click();

  await flush();

  expect(call).toHaveBeenCalledTimes(1);

  await typeInto(field('Max size (GiB)'), '8');
  await typeInto(field('Min parameters (B)'), '9');
  await typeInto(field('Max parameters (B)'), '8');

  button('Search').click();

  await flush();

  expect(call).toHaveBeenCalledTimes(1);

  await typeInto(field('Min parameters (B)'), '1');
  await chooseOption(root, 'Sort by', 'Newest');
  await chooseOption(root, 'Format', 'GGUF');

  call.mockResolvedValueOnce(ok({ matches: [] }));

  button('Search').click();

  await flush();

  expect(JSON.parse(call.mock.calls[1]?.[0].body ?? '')).toEqual({
    search: {
      format: 'gguf',
      hub: 'hf',
      maxParams: 8e9,
      maxSize: 8 * unit,
      minParams: 1e9,
      minSize: 1.5 * unit,
      query: 'demo',
      sort: 'created',
    },
  });

  expect(root.textContent).toContain('No matches');

  await chooseOption(root, 'Sort by', 'Downloads');
  await chooseOption(root, 'Sort by', 'Trending');
  await chooseOption(root, 'Format', 'All');
  await chooseOption(root, 'Format', 'MLX');

  call.mockResolvedValueOnce({ body: JSON.stringify({ error: 'no-modelscope' }), status: 502 });

  await chooseOption(root, 'Source', 'ModelScope');

  expect(root.textContent).toContain('ModelScope is unavailable');

  call.mockResolvedValueOnce(ok({ matches: [] }));

  button('Search').click();

  await flush();

  call.mockResolvedValueOnce(ok({ matches: [] }));

  await chooseOption(root, 'Source', 'Hugging Face');

  call.mockResolvedValueOnce(ok({ matches: [{ ...match, installed: true, params: null }] }));

  button('Reset filters').click();

  await flush();

  call.mockResolvedValueOnce(ok({ disk }));

  button(`Installed ${repository}`).click();

  await flush();

  expect(root.textContent).toContain('Free disk space');
});

it('allows an unbounded search and hides old library actions during a failed server refresh', async () => {
  const { button, call, field, root } = await start();

  await typeInto(field('Search models'), 'demo');

  call.mockResolvedValueOnce(ok({ matches: [match] }));
  button('Search').click();

  await flush();

  expect(JSON.parse(call.mock.calls[1]?.[0].body ?? '')).toEqual({
    search: { format: 'mlx', hub: 'hf', query: 'demo', sort: 'trending' },
  });

  const pending = deferred<GuestRequestResult>();

  call.mockReturnValueOnce(pending.promise);
  button('Refresh').click();

  await flush();

  expect(queryAllByRole(root, 'tab', 'Catalog')).toHaveLength(0);
  pending.resolve({ body: '{"error":"unreachable"}', status: 502 });

  await flush();

  expect(queryAllByRole(root, 'tab', 'Catalog')).toHaveLength(0);
  expect(getByRole(root, 'alert')).toBeDefined();
});

it('pages catalog results locally, returning to the same page from details and resetting on search', async () => {
  const matches = Array.from({ length: 11 }, (_, index) => ({ ...match, repo: `studio/model-${index}` }));
  const { button, call, field, root } = await start(ok({ matches }));

  expect(root.textContent).toContain('Page 1 of 3');
  expect(button('Details studio/model-4')).toBeDefined();
  expect(root.textContent).not.toContain('studio/model-5');
  button('Next').click();

  await flush();

  expect(call).toHaveBeenCalledTimes(1);
  expect(root.textContent).not.toContain('studio/model-4');
  expect(button('Details studio/model-9')).toBeDefined();

  call.mockResolvedValueOnce(ok({ detail: { ...detail, repo: 'studio/model-5' } }));

  button('Details studio/model-5').click();

  await flush();

  expect(queryAllByRole(root, 'button', 'Next')).toHaveLength(0);

  call.mockResolvedValueOnce(ok({ matches }));

  button('Back').click();

  await flush();

  expect(root.textContent).toContain('Page 2 of 3');

  await typeInto(field('Search models'), 'model');

  call.mockResolvedValueOnce(ok({ matches }));

  button('Search').click();

  await flush();

  expect(root.textContent).toContain('Page 1 of 3');
});

it('keeps downloads paged while polling and monitors transfers on other pages', async () => {
  const { button, call, root, tab } = await start();
  const tasks = Array.from({ length: 6 }, (_, index) => ({
    ...task,
    id: `task-${index}`,
    repo: `studio/model-${index}`,
    status: index === 0 ? 'downloading' : 'failed',
  }));

  vi.useFakeTimers();
  call.mockResolvedValueOnce(ok({ tasks }));

  tab('Downloads').click();

  await vi.advanceTimersByTimeAsync(30);

  expect(root.textContent).toContain('studio/model-4');
  expect(root.textContent).not.toContain('studio/model-5');
  button('Next').click();

  await vi.advanceTimersByTimeAsync(30);

  expect(call).toHaveBeenCalledTimes(2);
  expect(root.textContent).not.toContain('studio/model-0');

  call.mockResolvedValueOnce(ok({ tasks: tasks.map((item) => ({ ...item, progress: 70 })) }));

  await vi.advanceTimersByTimeAsync(2600);

  expect(root.textContent).toContain('Page 2 of 2');
  expect(root.textContent).toContain('70 %');

  call.mockResolvedValueOnce(ok({ tasks: tasks.slice(0, 5) }));

  button('Remove from history studio/model-5').click();

  await vi.advanceTimersByTimeAsync(30);

  expect(root.textContent).toContain('studio/model-0');
  expect(queryAllByRole(root, 'button', 'Next')).toHaveLength(0);
});

it('pages disk models and keeps the entire long name in the deletion confirmation', async () => {
  const { button, call, root, tab } = await start();
  const name = 'Studio-Extended-Context-Vision-Instruct-14B-Release-4bit';
  const models = Array.from({ length: 6 }, (_, index) => ({
    ...model,
    id: `model-${index}`,
    name: index === 5 ? name : `model-${index}`,
  }));

  call.mockResolvedValueOnce(ok({ disk: { ...disk, models } }));
  tab('Disk').click();

  await flush();

  expect(root.textContent).toContain('model-4');
  expect(root.textContent).not.toContain(name);
  button('Next').click();

  await flush();

  expect(call).toHaveBeenCalledTimes(2);
  expect(root.textContent).not.toContain('model-4');
  button(`Delete files ${name}`).click();

  await flush();

  expect(getByRole(root, 'alert').textContent).toContain(name);
  expect(button('Previous')).toHaveProperty('disabled', true);
  call.mockResolvedValueOnce(ok({ disk: { ...disk, models: models.slice(0, 5) } }));
  button('Delete files').click();

  await flush();

  expect(root.textContent).toContain('model-4');
  expect(queryAllByRole(root, 'button', 'Previous')).toHaveLength(0);
});

it('reviews a chosen file, checks available space and submits a download once', async () => {
  const { button, call, root, tab } = await start();

  const second = { label: 'demo-Q4.gguf', revision: 'b'.repeat(64), size: unit };

  call.mockResolvedValueOnce(ok({ detail: { ...detail, free: 2 * unit, size: 0, variants: [variant, second] } }));
  button(`Details ${repository}`).click();

  await flush();

  expect(root.textContent).toContain('Not enough disk space');
  getByRole(root, 'radio', second.label).click();

  await flush();

  button('Review download').click();

  await flush();

  expect(getByRole(root, 'alert').textContent).toContain('demo-Q4.gguf (1 GiB) to Mac');
  button('Cancel').click();

  await flush();

  button('Review download').click();

  await flush();

  const pending = deferred<GuestRequestResult>();

  call.mockReturnValueOnce(pending.promise);
  button('Download').click();
  button('Download').click();
  tab('Disk').click();

  await flush();

  expect(call).toHaveBeenCalledTimes(3);

  expect(JSON.parse(call.mock.calls[2]?.[0].body ?? '')).toEqual({
    download: { hub: 'hf', repo: repository, revision: second.revision },
  });

  pending.resolve(ok({ tasks: [task] }));

  await flush();

  expect(root.textContent).toContain('32 MiB/s');
  expect(root.textContent).toContain('50 %');
  expect(tab('Downloads').getAttribute('aria-selected')).toBe('true');
  button('Cancel download studio/demo-4bit').click();

  await flush();

  expect(getByRole(root, 'alert').textContent).toContain('Partial files');
  call.mockResolvedValueOnce(ok({ tasks: [{ ...task, status: 'cancelled' }] }));
  button('Cancel download').click();

  await flush();

  call.mockResolvedValueOnce(ok({ tasks: [{ ...task, speed: 0, status: 'failed', total: 0 }] }));
  button(`Retry ${repository}`).click();

  await flush();

  expect(root.textContent).toContain('Failed');
  call.mockResolvedValueOnce(ok({ tasks: [] }));
  button(`Remove from history ${repository}`).click();

  await flush();

  expect(root.textContent).toContain('No downloads');
  call.mockResolvedValueOnce(ok({ disk }));
  button('Disk').click();

  await flush();

  expect(root.textContent).toContain('Free disk space');
});

it('reviews updates separately from deleting files and reconciling a rediscovery', async () => {
  const { button, call, root, tab } = await start();

  const resident = { ...model, id: 'in-use', name: 'in-use', state: 'resident' };

  call.mockResolvedValueOnce(ok({ disk: { ...disk, models: [resident, model] } }));
  tab('Disk').click();

  await flush();

  expect(root.textContent).toContain('Release in Models first');
  expect(queryAllByRole(root, 'button', 'Delete files in-use')).toHaveLength(0);
  call.mockResolvedValueOnce(ok({ disk: { ...disk, checked: 1, updates: [repository] } }));
  button('Check updates').click();

  await flush();

  call.mockResolvedValueOnce(ok({ detail: { ...detail, updates: ['model.safetensors'] } }));
  button('Review update demo').click();

  await flush();

  expect(root.textContent).toContain('model.safetensors');
  button('Review download').click();

  await flush();

  expect(getByRole(root, 'alert').textContent).toContain('Replace the listed files');
  button('Cancel').click();

  await flush();

  call.mockResolvedValueOnce(ok({ disk }));
  button('Back').click();

  await flush();

  button('Delete files demo').click();

  await flush();

  expect(getByRole(root, 'alert').textContent).toContain('Permanently delete demo (1 GiB)');
  call.mockResolvedValueOnce(ok({ disk: { ...disk, models: [] } }));
  button('Delete files').click();

  await flush();

  expect(root.textContent).toContain('Files removed');
  expect(root.textContent).toContain('No models on disk');
  button('Rediscover').click();

  await flush();

  expect(getByRole(root, 'alert').textContent).toContain('load pinned models');
  call.mockResolvedValueOnce(ok({ disk }));
  getByRole(getByRole(root, 'alert'), 'button', 'Rediscover').click();

  await flush();

  expect(root.textContent).toContain('Inventory and provider catalog refreshed');
});

it('keeps missing permissions, unavailable variants and uncertain writes recoverable without replay', async () => {
  const { button, call, root, tab } = await start({ body: JSON.stringify({ error: 'forbidden' }), status: 502 });

  expect(root.textContent).toContain('administrative access');
  call.mockResolvedValueOnce(ok({ matches: [match] }));
  button('Read again').click();

  await flush();

  call.mockResolvedValueOnce(ok({ detail: { ...detail, variants: [] } }));
  button(`Details ${repository}`).click();

  await flush();

  expect(root.textContent).toContain('No compatible download');
  call.mockResolvedValueOnce(ok({ tasks: [] }));
  tab('Downloads').click();

  await flush();

  call.mockResolvedValueOnce(ok({ matches: [match] }));
  tab('Catalog').click();

  await flush();

  call.mockResolvedValueOnce(ok({ detail: { ...detail, free: null } }));
  button(`Details ${repository}`).click();

  await flush();

  expect(root.textContent).toContain('Not reported');
  button('Review download').click();

  await flush();

  call.mockRejectedValueOnce(new Error('lost'));
  button('Download').click();

  await flush();

  expect(root.textContent).toContain('Outcome unknown');
  call.mockResolvedValueOnce(ok({ tasks: [] }));
  button('Read again').click();

  await flush();

  expect(call.mock.calls.at(-1)?.[0].body).toBe('{"tasks":true}');
  call.mockResolvedValueOnce(ok({ disk }));
  tab('Disk').click();

  await flush();

  button('Rediscover').click();

  await flush();

  call.mockResolvedValueOnce({ body: JSON.stringify({ error: 'busy' }), status: 409 });
  getByRole(getByRole(root, 'alert'), 'button', 'Rediscover').click();

  await flush();

  expect(root.textContent).toContain('server is busy');
});

it('recovers server tasks after reopening and keeps keyboard focus as progress changes', async () => {
  const { button, call, dispose, root, tab } = await start();

  vi.useFakeTimers();
  call.mockResolvedValueOnce(ok({ tasks: [{ ...task, progress: 0, received: 0, speed: 512 }] }));
  tab('Downloads').click();

  await vi.advanceTimersByTimeAsync(30);

  expect(root.textContent).toContain('0 B / 4 GiB');
  expect(root.textContent).toContain('512 B/s');

  const cancel = button(`Cancel download ${repository}`);

  cancel.focus();
  call.mockResolvedValueOnce(ok({ tasks: [task] }));

  await vi.advanceTimersByTimeAsync(2600);

  expect(root.textContent).toContain('50 %');
  expect(document.activeElement).toBe(cancel);

  dispose();

  await vi.advanceTimersByTimeAsync(3000);
  expect(call).toHaveBeenCalledTimes(3);
  vi.useRealTimers();

  const reopened = await start();

  reopened.call.mockResolvedValueOnce(ok({ tasks: [task] }));
  reopened.tab('Downloads').click();

  await flush();

  expect(reopened.root.textContent).toContain('50 %');
  expect(reopened.call.mock.calls.at(-1)?.[0].body).toBe('{"tasks":true}');
});

it('drops stale replies, pauses hidden transfers and rereads the catalog when a download completes', async () => {
  const { button, call, root, tab } = await start();
  const pending = deferred<GuestRequestResult>();

  call.mockReturnValueOnce(pending.promise);
  button(`Details ${repository}`).click();

  await flush();

  call.mockResolvedValueOnce(ok({ tasks: [task] }));
  tab('Downloads').click();
  pending.resolve(ok({ detail }));

  await flush();

  expect(root.textContent).toContain('Downloading');
  vi.useFakeTimers();

  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);

  document.dispatchEvent(new Event('visibilitychange'));
  await vi.advanceTimersByTimeAsync(3000);
  expect(call).toHaveBeenCalledTimes(3);
  hidden.mockReturnValue(false);

  const history = { ...task, id: 'old', status: 'completed' };

  call.mockResolvedValueOnce(ok({ tasks: [history, task] }));
  document.dispatchEvent(new Event('visibilitychange'));

  await vi.advanceTimersByTimeAsync(30);

  call.mockResolvedValueOnce(ok({ tasks: [history, task] }));

  await vi.advanceTimersByTimeAsync(2600);

  expect(call.mock.calls.at(-1)?.[0].path).toBe('/servers/1/1/library');
  call.mockResolvedValueOnce(ok({ tasks: [history, { ...task, status: 'completed' }] }));

  await vi.advanceTimersByTimeAsync(2600);

  expect(root.textContent).toContain('Transfer complete');
  expect(call.mock.calls.at(-1)?.[0].path).toBe('/servers/1/1/snapshot');
});

import { assert, expect, it, onTestFinished, vi } from 'vite-plus/test';

import { serverInput, serverRef } from 'omlx/servers/servers.ts';

import { StatusSection } from '../status/status.tsx';
import { chooseOption, flush, getByLabelText, getByRole, mountView, queryAllByRole, typeInto } from '../testing/testing.ts';

import { Panel } from './panel.tsx';

import type { SectionStorage } from '../sections/sections.types.ts';
import type { Activity } from 'omlx/activity/activity.types.ts';
import type { Command, Snapshot } from 'omlx/models/models.types.ts';
import type { ServerInfo, ServerInput } from 'omlx/servers/servers.types.ts';
import type { GuestRequest, GuestRequestResult, HostClient } from '@openchamber/sdk';

const enter = () => new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Enter' });

function setup(empty = false, status = false, storage?: SectionStorage) {
  const origin = 'https://example.test';

  const snapshot: Snapshot = {
    active: 0,
    catalogError: null,
    defaultModel: 'alpha',
    inventoryError: null,
    job: null,
    limit: 2 ** 32,
    loaded: 0,
    memory: 2 ** 30,
    models: [{ actionable: true, chat: true, id: 'alpha', loaded: false, loading: false, pinned: false }],
    origin,
    statusError: null,
    total: 1,
    version: '0.8.7',
  };

  const commands: Command[] = [];
  const servers: ServerInfo[] = empty ? [] : [{ hasKey: true, id: 1, name: 'Mac', origin, revision: 1 }];
  const saved: ServerInput[] = [];
  const state = { fail: false, first: Promise.resolve(), locale: (_tag: string) => {}, polls: 0 };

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
    onLocale(receive: (language: string) => void) {
      state.locale = receive;
      receive('es');

      return () => {
        state.locale = () => {};
      };
    },
    onStatusControl: vi.fn<HostClient['onStatusControl']>().mockReturnValue(vi.fn()),
    openSurface: vi.fn<(id: string) => Promise<void>>().mockResolvedValue(undefined),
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
        const input: Command = JSON.parse(request.body ?? '');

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
    setHeight: vi.fn<(height: number) => Promise<void>>().mockResolvedValue(undefined),
    setStatusControls: vi.fn<HostClient['setStatusControls']>().mockResolvedValue(undefined),
  };

  const view = mountView(() => status ? <StatusSection host={host} /> : <Panel host={host} storage={storage} />);

  onTestFinished(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllGlobals();

    view.dispose();

    view.root.remove();
  });

  const field = getByLabelText.bind(null, view.root);

  function fill(label: string, value: string) {
    const input = field(label);

    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  return { ...view, activity, commands, field, fill, host, saved, servers, snapshot, state };
}

it('edits chat defaults independently, preserving zero and unsaved drafts across model changes', async () => {
  const view = setup();
  const first = view.snapshot.models[0];

  assert.isDefined(first);
  first.reasoningLevels = ['off', 'low', 'high'];
  view.snapshot.models.push({ ...first, context: 128, id: 'beta', reasoningLevels: [] });

  await flush();

  const button = (name: string) => getByRole(view.root, 'button', name);

  expect(queryAllByRole(view.root, 'tab', 'Chat')).toHaveLength(0);
  button('Configurar chat de alpha').click();

  await flush();

  expect(getByRole(view.root, 'dialog', 'alpha')).toHaveProperty('open', true);
  expect(view.root.textContent).toContain('Entrada: texto');
  expect(button('Probar herramientas')).toHaveProperty('disabled', true);

  await typeInto(view.field('Temperatura'), '0');
  await typeInto(view.field('Ajustar Top P'), '0.4');
  await typeInto(view.field('Semilla'), '17');
  await typeInto(view.field('Semilla'), '');
  await typeInto(view.field('Semilla'), '3');
  await chooseOption(view.root, 'Esfuerzo', 'low');
  await chooseOption(view.root, 'Esfuerzo', 'Heredar');
  await chooseOption(view.root, 'Esfuerzo', 'high');

  const sequences = 'Secuencias de parada (hasta cuatro líneas de 128 caracteres)';
  const stop = getByRole(view.root, 'textarea', sequences);

  assert.instanceOf(stop, HTMLTextAreaElement);
  stop.value = 'end\nhalt';
  stop.dispatchEvent(new Event('input', { bubbles: true }));

  await flush();

  getByRole(view.root, 'switch', 'Mostrar en OpenCode').click();

  await flush();

  button('Cerrar y conservar el borrador').click();

  await flush();

  expect(queryAllByRole(view.root, 'dialog')).toHaveLength(0);
  expect(view.root.textContent).toContain('Borrador');
  button('Configurar chat de beta').click();

  await flush();

  expect(view.root.textContent).not.toContain('Razonamiento');
  expect(view.field('Temperatura').value).toBe('');
  await typeInto(view.field('Máx. de salida'), '129');
  expect(getByRole(view.root, 'alert').textContent).toContain('Revisa los rangos');
  expect(button('Guardar')).toHaveProperty('disabled', true);
  button('Descartar').click();

  await flush();

  button('Cerrar y conservar el borrador').click();

  await flush();

  button('Configurar chat de alpha').click();

  await flush();

  expect(view.field('Temperatura').value).toBe('0');
  expect(view.field('Top P').value).toBe('0.4');
  button('Heredar Semilla').click();

  await flush();

  const edit = {
    id: 'alpha',
    parameters: { reasoning_effort: 'high', stop: ['end', 'halt'], temperature: 0, top_p: 0.4 },
    revision: 0,
    visible: false,
  };

  const call = vi.spyOn(view.host, 'serviceRequest').mockResolvedValueOnce({
    body: JSON.stringify({ ...edit, revision: 1, tools: false }),
    status: 200,
  });

  button('Guardar').click();
  button('Guardar').click();

  await flush();

  expect(call).toHaveBeenCalledTimes(1);
  expect(call.mock.calls[0]?.[0]).toMatchObject({ method: 'POST', path: '/servers/1/1/chat' });
  expect(JSON.parse(call.mock.calls[0]?.[0].body ?? '')).toEqual(edit);
  expect(getByRole(view.root, 'status').textContent).toContain('Guardado');
  expect(button('Guardar')).toHaveProperty('disabled', true);

  button('Heredar todo').click();

  await flush();

  expect(view.field('Temperatura').value).toBe('');

  const reopened = getByRole(view.root, 'textarea', sequences);

  expect(reopened).toHaveProperty('value', '');
  reopened.dispatchEvent(new Event('input', { bubbles: true }));

  await flush();

  call.mockResolvedValueOnce({ body: JSON.stringify({ error: 'stale' }), status: 409 });
  button('Guardar').click();

  await flush();

  expect(getByRole(view.root, 'alert').textContent).toContain('cambió');
  expect(button('Guardar')).toHaveProperty('disabled', false);
});

it('blocks diagnostics while loading or generating but allows local edits', async () => {
  const view = setup();
  const first = view.snapshot.models[0];

  assert.isDefined(first);
  first.loaded = true;
  first.loading = true;
  view.snapshot.models.push({ ...first, id: 'beta', loading: false });
  view.activity.active = 1;

  await flush();

  const button = (name: string) => getByRole(view.root, 'button', name);

  for (const id of ['alpha', 'beta']) {
    button(`Configurar chat de ${id}`).click();

    await flush();

    expect(button('Probar herramientas')).toHaveProperty('disabled', true);
    await typeInto(view.field('Contexto local'), '2048');
    expect(button('Guardar')).toHaveProperty('disabled', false);
    button('Cerrar y conservar el borrador').click();

    await flush();
  }
});

it('confirms tool probes, localizes pending results and rejects mismatched replies', async () => {
  const view = setup();
  const first = view.snapshot.models[0];

  assert.isDefined(first);
  first.loaded = true;
  first.images = true;

  await flush();

  getByRole(view.root, 'button', 'Configurar chat de alpha').click();

  await flush();

  const button = (name: string) => getByRole(view.root, 'button', name);
  const call = vi.spyOn(view.host, 'serviceRequest');
  const result = Promise.withResolvers<GuestRequestResult>();

  button('Probar herramientas').click();

  await flush();

  expect(getByRole(view.root, 'alert').textContent).toContain('alpha en Mac');
  expect(call).not.toHaveBeenCalled();
  button('Cancelar').click();

  await flush();

  button('Probar herramientas').click();

  await flush();

  call.mockReturnValueOnce(result.promise);
  button('Ejecutar prueba').click();

  await flush();

  expect(call.mock.calls[0]?.[0].path).toBe('/servers/1/1/probe');
  view.state.locale('en');

  await flush();

  expect(getByRole(view.root, 'status').textContent).toContain('Testing');

  const cancel = new Event('cancel', { cancelable: true });

  getByRole(view.root, 'dialog', 'alpha').dispatchEvent(cancel);
  expect(cancel.defaultPrevented).toBe(true);

  const saved = { id: 'alpha', parameters: {}, revision: 1, tools: true, visible: true };

  result.resolve({ body: JSON.stringify(saved), status: 200 });

  await flush();

  expect(getByRole(view.root, 'status').textContent).toContain('verified and enabled');
  button('Test tools').click();

  await flush();

  call.mockResolvedValueOnce({ body: JSON.stringify({ ...saved, revision: 2, tools: false }), status: 200 });
  button('Run test').click();

  await flush();

  expect(getByRole(view.root, 'status').textContent).toContain('verification failed');
  await typeInto(view.field('Temperature'), '1');
  call.mockResolvedValueOnce({ body: JSON.stringify(saved), status: 200 });
  button('Save').click();

  await flush();

  expect(getByRole(view.root, 'alert')).toBeDefined();
  expect(view.field('Temperature').value).toBe('1');
});

it('keeps a dirty draft when refresh and save race, and requires discarding a conflicting revision', async () => {
  const view = setup();
  const first = view.snapshot.models[0];

  assert.isDefined(first);

  await flush();

  getByRole(view.root, 'button', 'Configurar chat de alpha').click();

  await flush();

  await typeInto(view.field('Temperatura'), '0.6');

  const call = vi.spyOn(view.host, 'serviceRequest');
  const refresh = getByRole(view.root, 'button', 'Actualizar');

  first.settings = { id: first.id, parameters: { temperature: 0 }, revision: 1, tools: false, visible: true };
  refresh.click();
  refresh.click();
  getByRole(view.root, 'button', 'Guardar').click();

  await flush();

  expect(call.mock.calls.map(([request]) => request.path)).toEqual([
    '/servers',
    '/servers/1/1/snapshot',
    '/servers/1/1/activity',
  ]);

  expect(view.field('Temperatura').value).toBe('0.6');
  expect(getByRole(view.root, 'alert').textContent).toContain('cambió');
  expect(getByRole(view.root, 'button', 'Guardar')).toHaveProperty('disabled', true);
  getByRole(view.root, 'button', 'Descartar').click();

  await flush();

  expect(view.field('Temperatura').value).toBe('0');
});

it('ignores a late settings response after the panel closes', async () => {
  const view = setup();
  const pending = Promise.withResolvers<GuestRequestResult>();

  await flush();

  getByRole(view.root, 'button', 'Configurar chat de alpha').click();

  await flush();

  await typeInto(view.field('Temperatura'), '0.5');
  vi.spyOn(view.host, 'serviceRequest').mockReturnValueOnce(pending.promise);
  getByRole(view.root, 'button', 'Guardar').click();

  await flush();

  view.dispose();

  pending.resolve({ body: '{}', status: 409 });

  await flush();

  expect(view.root.textContent).toBe('');
});

it('only offers chat settings for eligible models, including those hidden locally', async () => {
  const view = setup();
  const first = view.snapshot.models[0];

  assert.isDefined(first);
  view.snapshot.models.push({ ...first, chat: false, id: 'embed' });
  first.settings = { id: first.id, parameters: {}, revision: 1, tools: false, visible: false };

  await flush();

  expect(queryAllByRole(view.root, 'button', 'Configurar chat de embed')).toHaveLength(0);
  expect(view.root.textContent).toContain('Oculto en OpenCode');
  getByRole(view.root, 'button', 'Configurar chat de alpha').click();

  await flush();

  expect(getByRole(view.root, 'switch', 'Mostrar en OpenCode').getAttribute('aria-checked')).toBe('false');
  expect(view.root.textContent).toContain('Contexto estimado');
});

it('limits the local window to the server and the output to the local window, showing native capacity separately', async () => {
  const view = setup();
  const first = view.snapshot.models[0];

  assert.isDefined(first);
  first.context = 524_288;
  first.nativeContext = 1_048_576;
  first.output = 32_768;

  await flush();

  const button = (name: string) => getByRole(view.root, 'button', name);

  button('Configurar chat de alpha').click();

  await flush();

  const dialog = getByRole(view.root, 'dialog', 'alpha');
  const context = view.field('Contexto local');
  const output = view.field('Máx. de salida');

  expect(dialog.textContent).toContain('Nativo: 1.048.576');
  expect(dialog.textContent).toContain('Salida oMLX: 32.768');
  expect(dialog.textContent).toContain('Contexto oMLX: 524.288');
  expect(dialog.dispatchEvent(new Event('cancel', { cancelable: true }))).toBe(true);
  expect(context.max).toBe('524288');
  expect(context.placeholder).toBe('524288');
  expect(output.placeholder).toBe('4096');

  await typeInto(context, '8192');

  expect(output.placeholder).toBe('2048');
  expect(output.value).toBe('');

  await typeInto(context, '1048576');

  expect(button('Guardar')).toHaveProperty('disabled', true);

  await typeInto(view.field('Ajustar Contexto local'), '16384');

  expect(context.value).toBe('16384');
  expect(output.max).toBe('16384');

  await typeInto(output, '32768');

  expect(button('Guardar')).toHaveProperty('disabled', true);

  await typeInto(output, '4096');

  expect(button('Guardar')).toHaveProperty('disabled', false);
  button('Heredar Contexto local').click();

  await flush();

  expect(output.max).toBe('524288');
  expect(output.value).toBe('4096');
  button('Heredar todo').click();

  await flush();

  expect(output.value).toBe('');
  expect(button('Guardar')).toHaveProperty('disabled', true);
});

it('shows server totals, phases, unavailable counters and memory pressure without conflating null and zero', async () => {
  vi.useFakeTimers();

  const view = setup();
  const first = view.snapshot.models[0];

  assert.isDefined(first);
  view.snapshot.memory = view.snapshot.limit * 0.75;

  view.snapshot.models = [
    { ...first, id: 'pinned', pinned: true },
    { ...first, actionable: false, id: 'hidden' },
    { ...first, id: 'loading', loading: true },
    { ...first, context: 8192, id: 'disk' },
    { ...first, id: 'busy', loaded: true },
    { ...first, id: 'queued', loaded: true },
    { ...first, id: 'prefill', loaded: true },
    { ...first, id: 'generation', loaded: true },
  ];

  view.snapshot.total = view.snapshot.models.length;

  const sample = {
    active: 0,
    elapsed: null,
    generated: null,
    generating: 0,
    id: 'generation',
    prefilling: 0,
    prompt: null,
    speed: null,
    waiting: 0,
  };

  view.activity.models = [
    { ...sample, active: 1, id: 'busy' },
    { ...sample, id: 'queued', waiting: 1 },
    { ...sample, id: 'prefill', prefilling: 1 },
    { ...sample, generating: 1 },
  ];

  view.activity.detailError = 'invalid-data';
  await vi.advanceTimersByTimeAsync(20);

  const expected = [
    'En uso',
    'En cola',
    'Procesando entrada',
    'Generando',
    'En disco',
    'Fijado',
    'Aciertos de caché',
    '76 %',
    'No se pudo consultar la actividad',
  ];

  for (const label of expected) {
    expect(view.root.textContent).toContain(label);
  }

  getByRole(view.root, 'button', 'Siguiente').click();
  await vi.advanceTimersByTimeAsync(20);
  expect(view.root.textContent).toContain('tokens de contexto');
  expect(view.root.textContent).toContain('Solo lectura');
  expect(view.root.textContent).toContain('Cargando…');
  getByRole(view.root, 'button', 'Anterior').click();
  view.activity.cache = null;
  view.activity.average = null;
  view.activity.memory = view.snapshot.limit;
  await vi.advanceTimersByTimeAsync(5000);
  expect(view.root.textContent).not.toContain('76 %');
  getByRole(view.root, 'button', 'Modelos').click();
  await vi.advanceTimersByTimeAsync(20);
  expect(view.root.textContent).not.toContain('Fijado');
  expect(view.root.textContent).not.toContain('En disco');

  const graph = getByRole(view.root, 'group', 'Generación del servidor en los últimos 60 segundos');

  expect(graph.textContent).toContain('Sin datos');
  expect(graph.textContent).toContain('Pico —');
  view.snapshot.limit = 0;
  getByRole(view.root, 'button', 'Actualizar').click();
  await vi.advanceTimersByTimeAsync(20);
  expect(view.root.textContent).not.toContain('Infinity');
});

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
  expect(view.root.textContent).toContain('No se puede acceder');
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
  expect(view.root.textContent).toContain('La clave no permite');
  expect(view.state.polls).toBe(1);
});

it('shows each server independently, rejects late activity and shows memory with no known limit', async () => {
  const view = setup(false, true);
  const second = { hasKey: true, id: 2, name: 'Other', origin: 'https://other.test', revision: 1 };
  const original = view.host.serviceRequest.bind(view.host);
  const slow = Promise.withResolvers<GuestRequestResult>();

  view.servers.push(second);

  vi.spyOn(view.host, 'serviceRequest').mockImplementation((request) => request.path === '/servers/1/1/activity'
    ? slow.promise
    : original(request));

  await flush();

  view.activity.memory = 0;
  view.activity.loading = 1;
  getByRole(view.root, 'button', 'Actualizar').click();

  await flush();

  const other = getByRole(view.root, 'group', 'Other · https://other.test');

  expect(view.root.textContent).not.toContain('Servidores ·');
  expect(other.textContent).toContain('Other');
  expect(other.textContent).not.toContain('https://other.test');
  expect(getByRole(other, 'strong', 'Other').title).toBe('https://other.test');
  expect(getByRole(view.root, 'button', 'Actualizar')).toBeDefined();
  expect(getByRole(view.root, 'button', 'Abrir panel de oMLX')).toBeDefined();
  expect(queryAllByRole(view.root, 'button', 'Servidor activo')).toHaveLength(0);
  expect(getByRole(view.root, 'group', 'Mac · https://example.test').textContent).toContain('Sin datos');
  expect(other.textContent).toContain('Cargando…');
  expect(other.textContent).toContain('0,0 GiB');
  view.servers.shift();
  getByRole(view.root, 'button', 'Actualizar').click();

  await flush();

  slow.resolve({ body: '{"error":"forbidden"}', status: 403 });

  await flush();

  expect(view.root.textContent).not.toContain('Mac');
  expect(queryAllByRole(view.root, 'alert')).toHaveLength(0);
  view.activity.limit = 2 ** 30;

  view.activity.models = [{
    active: 0,
    elapsed: null,
    generated: null,
    generating: 0,
    id: 'other-model',
    prefilling: 0,
    prompt: null,
    speed: null,
    waiting: 1,
  }];

  getByRole(view.root, 'button', 'Actualizar').click();

  await flush();

  expect(view.root.textContent).toContain('other-model');
});

it('limits concurrent reads, isolates failures and skips queued servers after closing Work Status', async () => {
  const view = setup(true, true);
  const slow = Promise.withResolvers<GuestRequestResult>();
  const original = view.host.serviceRequest.bind(view.host);
  const reads: string[] = [];

  await flush();

  for (let id = 1; id <= 6; id++) {
    view.servers.push({ hasKey: true, id, name: `Host ${id}`, origin: `https://${id}.test`, revision: 1 });
  }

  vi.spyOn(view.host, 'serviceRequest').mockImplementation((request) => {
    if (request.path === '/servers') {
      return original(request);
    }

    reads.push(request.path);

    return request.path === '/servers/2/1/activity'
      ? Promise.resolve({ body: '{"error":"forbidden"}', status: 403 })
      : slow.promise;
  });

  const refresh = getByRole(view.root, 'button', 'Actualizar');

  refresh.click();
  refresh.click();

  await flush();

  expect(reads).toEqual([1, 2, 3, 4, 5].map((id) => `/servers/${id}/1/activity`));
  expect(getByRole(view.root, 'group', 'Host 2 · https://2.test').textContent).toContain('La clave no permite');
  expect(queryAllByRole(view.root, 'alert')).toHaveLength(1);

  view.dispose();

  slow.resolve({ body: JSON.stringify(view.activity), status: 200 });

  await flush();

  expect(reads).toHaveLength(5);
});

it('moves both actions to the native title and handles refresh and open-panel events', async () => {
  const view = setup(false, true);

  await flush();

  const directory = view.host.onDirectory.mock.calls[0]?.[0];
  const activate = view.host.onStatusControl.mock.calls[0]?.[0];

  assert.isDefined(directory);
  assert.isDefined(activate);

  expect(view.host.setStatusControls).not.toHaveBeenCalled();
  directory(null);

  await flush();

  expect(view.host.setStatusControls).toHaveBeenCalledWith([
    { disabled: false, id: 'refresh', kind: 'button', label: '↻' },
    { id: 'open-panel', kind: 'button', label: '↗' },
  ]);

  expect(queryAllByRole(view.root, 'button')).toHaveLength(0);
  activate({ id: 'unknown' });

  expect(view.host.openSurface).not.toHaveBeenCalled();
  activate({ id: 'open-panel' });

  expect(view.host.openSurface).toHaveBeenCalledWith('plugin:omlx');
  view.servers.push({ hasKey: false, id: 2, name: 'Studio', origin: 'https://studio.test', revision: 1 });

  activate({ id: 'refresh' });

  await flush();

  expect(view.root.textContent).toContain('Studio');
  expect(queryAllByRole(view.root, 'button')).toHaveLength(0);

  view.dispose();

  expect(view.host.onDirectory.mock.results[0]?.value).toHaveBeenCalledOnce();
  expect(view.host.onStatusControl.mock.results[0]?.value).toHaveBeenCalledOnce();
});

it('keeps frame actions on rejected publication and ignores late header acknowledgements', async () => {
  const view = setup(false, true);
  const slow = Promise.withResolvers<void>();

  await flush();

  const directory = view.host.onDirectory.mock.calls[0]?.[0];

  assert.isDefined(directory);
  view.host.setStatusControls.mockReturnValueOnce(slow.promise).mockRejectedValueOnce(new Error('unsupported'));
  directory('/first');

  await flush();

  directory('/second');

  await flush();

  slow.resolve();

  await flush();

  expect(view.host.setStatusControls).toHaveBeenCalledTimes(2);
  expect(getByRole(view.root, 'button', 'Actualizar')).toBeDefined();
  expect(getByRole(view.root, 'button', 'Abrir panel de oMLX')).toBeDefined();
});

it('opens the panel from an empty status and reports missing credentials and bridge failures', async () => {
  const view = setup(true, true);

  await flush();

  expect(view.root.textContent).toContain('Añade un servidor');
  view.host.openSurface.mockRejectedValueOnce(new Error('denied'));

  const open = getByRole(view.root, 'button', 'Abrir panel de oMLX');

  open.click();

  await flush();

  expect(view.root.textContent).toContain('no pudo abrir');
  open.click();
  view.servers.push({ hasKey: false, id: 1, name: 'Public', origin: 'https://example.test', revision: 1 });
  getByRole(view.root, 'button', 'Actualizar').click();

  await flush();

  expect(view.host.openSurface).toHaveBeenCalledWith('plugin:omlx');
  expect(view.root.textContent).toContain('Añade una clave');

  view.state.fail = true;
  getByRole(view.root, 'button', 'Actualizar').click();

  await flush();

  expect(view.root.textContent).toContain('Servicio de la extensión inaccesible');
});

it('retries rejected frame height changes and deduplicates settled sizes', async () => {
  const observed: ResizeObserverCallback[] = [];
  const observer = { disconnect: vi.fn<() => void>(), observe: vi.fn<() => void>(), unobserve: vi.fn<() => void>() };

  vi.stubGlobal('ResizeObserver', new Proxy(ResizeObserver, {
    construct(_target, args: [ResizeObserverCallback]) {
      const [callback] = args;

      observed.push(callback);

      return observer;
    },
  }));

  const view = setup(true, true);
  const [resize] = observed;

  assert.isDefined(resize);
  vi.spyOn(document.body, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 300, 134.5));
  view.host.setHeight.mockRejectedValueOnce(new Error('resizing disabled'));
  resize([], observer);

  await flush();

  resize([], observer);
  resize([], observer);
  expect(view.host.setHeight).toHaveBeenCalledTimes(2);
  expect(view.host.setHeight).toHaveBeenCalledWith(135);
});

it('shows connection diagnostics without offering manual chat setup', async () => {
  const view = setup();

  await flush();

  getByRole(view.root, 'tab', 'Servidor').click();

  await flush();

  expect(queryAllByRole(view.root, 'button', 'Configurar chat')).toHaveLength(0);
  expect(view.root.textContent).toContain('En línea');
  getByRole(view.root, 'button', 'Diagnóstico').click();
  getByRole(view.root, 'button', 'Conexión').click();

  await flush();

  getByRole(view.root, 'button', 'Conexión').click();
  view.snapshot.defaultModel = null;
  view.snapshot.active = null;
  view.snapshot.statusError = 'forbidden';
  view.snapshot.models = [];

  const [server] = view.servers;

  assert.isDefined(server);
  server.origin = 'http://localhost:8765';
  server.revision++;
  getByRole(view.root, 'button', 'Actualizar').click();

  await flush();

  expect(view.root.textContent).toContain('Limitado');
  expect(view.root.textContent).toContain('HTTP');
  vi.spyOn(view.host, 'serviceRequest').mockResolvedValueOnce({ body: '[]', status: 502 });
  getByRole(view.root, 'button', 'Actualizar').click();

  await flush();

  expect(view.root.textContent).toContain('Resultado desconocido');
  expect(view.root.textContent).not.toContain('En línea');
});

it('handles storage errors, missing snapshots, incorrect origins and unavailable activity', async () => {
  const view = setup(false, false, {
    get: vi.fn<SectionStorage['get']>().mockRejectedValue(new Error('disabled')),
    set: vi.fn<SectionStorage['set']>(),
  });

  await flush();

  expect(view.root.textContent).toContain('preferencias');

  const original = view.host.serviceRequest.bind(view.host);
  const bridge = vi.spyOn(view.host, 'serviceRequest');

  for (const [path, body, message] of [
    ['snapshot', '{}', 'Último estado conocido'],
    ['snapshot', JSON.stringify({ ...view.snapshot, origin: 'https://different.test' }), 'El servidor o el modelo cambió'],
    ['activity', '{"error":"forbidden"}', 'La clave no permite'],
  ] as const) {
    bridge.mockImplementation((request) => request.path.endsWith(path)
      ? Promise.resolve({ body, status: path === 'activity' ? 403 : 200 })
      : original(request));

    getByRole(view.root, 'button', 'Actualizar').click();

    await flush();

    expect(view.root.textContent).toContain(message);
  }
});

it('protects an in-flight edit, validates Enter and recovers from rejected saves and removals', async () => {
  const view = setup(true);

  await flush();

  getByRole(view.root, 'tab', 'Modelos').click();

  await flush();

  getByRole(view.root, 'button', 'Añadir servidor').click();

  await flush();

  view.fill('Dirección de oMLX', 'https://example.test');

  const name = view.field('Nombre');

  await flush();

  name.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }));
  name.dispatchEvent(enter());

  await flush();

  expect(view.root.textContent).toContain('Revisa el nombre');
  view.fill('Nombre', 'Mac');

  await flush();

  const slow = Promise.withResolvers<GuestRequestResult>();
  const bridge = vi.spyOn(view.host, 'serviceRequest').mockReturnValueOnce(slow.promise);

  name.dispatchEvent(enter());
  name.dispatchEvent(enter());

  await flush();

  getByRole(view.root, 'tab', 'Servidor').click();
  slow.resolve({ body: '{"error":"duplicate"}', status: 409 });

  await flush();

  expect(view.root.textContent).toContain('Ya hay un servidor');
  expect(bridge).toHaveBeenCalledTimes(1);
  name.dispatchEvent(enter());

  await flush();

  getByRole(view.root, 'tab', 'Configuración').click();

  await flush();

  expect(view.root.textContent).toContain('Sin clave');
  getByRole(view.root, 'button', 'Editar Mac').click();

  await flush();

  getByRole(view.root, 'button', 'Cancelar').click();

  await flush();

  for (const action of ['Cancelar', 'Eliminar']) {
    getByRole(view.root, 'button', 'Eliminar Mac').click();

    await flush();

    bridge.mockResolvedValueOnce({ body: '{}', status: 200 });
    getByRole(view.root, 'button', action).click();

    await flush();
  }

  expect(view.root.textContent).toContain('Resultado desconocido');
  expect(view.servers).toHaveLength(1);
});

it('stops polling pending operations while hidden and reconciles an interrupted operation', async () => {
  vi.useFakeTimers();

  const view = setup();
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  const bridge = vi.spyOn(view.host, 'serviceRequest');

  await vi.advanceTimersByTimeAsync(20);
  document.dispatchEvent(new Event('visibilitychange'));
  getByRole(view.root, 'button', 'Cargar alpha').click();
  await vi.advanceTimersByTimeAsync(20);
  getByRole(view.root, 'button', 'Cargar').click();
  await vi.advanceTimersByTimeAsync(2100);
  expect(view.commands).toHaveLength(1);
  hidden.mockReturnValue(true);
  document.dispatchEvent(new Event('visibilitychange'));
  bridge.mockClear();
  await vi.advanceTimersByTimeAsync(5000);
  expect(bridge).not.toHaveBeenCalled();
  view.snapshot.job = null;
  hidden.mockReturnValue(false);
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.advanceTimersByTimeAsync(20);
  expect(view.root.textContent).toContain('Resultado desconocido');
  expect(view.commands).toHaveLength(1);
});

it('discards a double confirmation and an uncertain bridge write without retrying', async () => {
  const view = setup();

  view.snapshot.models = view.snapshot.models.map((model) => ({ ...model, loaded: true }));

  await flush();

  getByRole(view.root, 'button', 'Liberar alpha').click();

  await flush();

  const button = getByRole(view.root, 'button', 'Liberar');
  const bridge = vi.spyOn(view.host, 'serviceRequest').mockRejectedValueOnce(new Error('lost'));

  button.click();
  button.click();

  await flush();

  expect(bridge.mock.calls.filter(([request]) => request.method === 'POST')).toHaveLength(1);
  expect(view.root.textContent).toContain('Resultado desconocido');
});

it.each([true, false])('ignores the server list after a frame closes (status: %s)', async (status) => {
  const view = setup(false, status);

  await flush();

  const slow = Promise.withResolvers<GuestRequestResult>();
  const bridge = vi.spyOn(view.host, 'serviceRequest').mockReturnValueOnce(slow.promise);

  getByRole(view.root, 'button', 'Actualizar').click();

  await flush();

  view.dispose();

  slow.resolve({ body: JSON.stringify(view.servers), status: 200 });

  await flush();

  expect(bridge).toHaveBeenCalledOnce();
});

it('hides connection actions until the initial list recovers', async () => {
  const view = setup(true);

  await flush();

  view.state.fail = true;
  getByRole(view.root, 'button', 'Actualizar').click();

  await flush();

  expect(queryAllByRole(view.root, 'button', 'Guardar')).toHaveLength(0);
  expect(queryAllByRole(view.root, 'button', 'Añadir servidor')).toHaveLength(0);
  view.state.fail = false;
  getByRole(view.root, 'button', 'Actualizar').click();

  await flush();

  expect(getByRole(view.root, 'button', 'Guardar')).toBeDefined();
});

it('keeps limited diagnostics folded and shows a graph without inventing throughput', async () => {
  const view = setup();

  view.snapshot.statusError = 'forbidden';

  await flush();

  getByRole(view.root, 'tab', 'Servidor').click();

  await flush();

  expect(view.root.textContent).toContain('Limitado');
  expect(getByRole(view.root, 'button', 'Diagnóstico').getAttribute('aria-expanded')).toBe('false');
  getByRole(view.root, 'tab', 'Modelos').click();

  await flush();

  const graph = getByRole(view.root, 'group', 'Generación del servidor en los últimos 60 segundos');

  expect(graph.textContent).toContain('Sin datos');
  expect(graph.textContent).not.toContain('0 tok/s');
});

it.each([true, false])('does not resume reads after closing during a write (settings: %s)', async (settings) => {
  const view = setup(settings);

  await flush();

  if (settings) {
    view.fill('Nombre', 'Mac');
    view.fill('Dirección de oMLX', 'https://example.test');
  } else {
    getByRole(view.root, 'button', 'Cargar alpha').click();
  }

  await flush();

  const slow = Promise.withResolvers<GuestRequestResult>();
  const bridge = vi.spyOn(view.host, 'serviceRequest').mockReturnValueOnce(slow.promise);

  getByRole(view.root, 'button', settings ? 'Guardar' : 'Cargar').click();

  await flush();

  view.dispose();

  slow.resolve({ body: '{}', status: 500 });

  await flush();

  expect(bridge).toHaveBeenCalledOnce();
});

function modelActions(root: ParentNode) {
  return queryAllByRole(root, 'button')
    .map((button) => button.getAttribute('aria-label'))
    .filter((label) => label?.startsWith('Cargar ') || label?.startsWith('Liberar '));
}

it('pages the ordered inventory locally in groups of five and clears off-page confirmations', async () => {
  const view = setup();
  const first = view.snapshot.models[0];

  assert.isDefined(first);

  view.snapshot.models = Array.from({ length: 11 }, (_, index) => ({
    ...first,
    id: `model-${index}`,
    loaded: index === 10,
  }));

  view.snapshot.loaded = 1;
  view.snapshot.total = 11;

  await flush();

  const requests = vi.spyOn(view.host, 'serviceRequest');
  const button = (name: string) => getByRole(view.root, 'button', name);

  expect(view.root.textContent).toContain('1 de 11 en memoria');
  expect(getByRole(view.root, 'status').textContent).toBe('Página 1 de 3');
  expect(button('Anterior')).toHaveProperty('disabled', true);

  expect(modelActions(view.root)).toEqual([
    'Liberar model-10',
    'Cargar model-0',
    'Cargar model-1',
    'Cargar model-2',
    'Cargar model-3',
  ]);

  button('Cargar model-3').click();

  await flush();

  expect(getByRole(view.root, 'alert').textContent).toContain('model-3');
  button('Siguiente').click();

  await flush();

  expect(modelActions(view.root)).toEqual([
    'Cargar model-4',
    'Cargar model-5',
    'Cargar model-6',
    'Cargar model-7',
    'Cargar model-8',
  ]);

  button('Siguiente').click();

  await flush();

  expect(modelActions(view.root)).toEqual(['Cargar model-9']);
  view.state.locale('en');

  await flush();

  expect(getByRole(view.root, 'status').textContent).toBe('Page 3 of 3');
  expect(button('Load model-9')).toBeDefined();
  expect(button('Next')).toHaveProperty('disabled', true);
  button('Previous').click();

  await flush();

  expect(getByRole(view.root, 'status').textContent).toBe('Page 2 of 3');
  button('Previous').click();

  await flush();

  expect(queryAllByRole(view.root, 'alert')).toHaveLength(0);
  expect(button('Load model-3')).toHaveProperty('disabled', false);
  expect(requests).not.toHaveBeenCalled();
});

it('keeps the current page through activity updates and clamps it when the inventory shrinks', async () => {
  vi.useFakeTimers();

  const view = setup();
  const first = view.snapshot.models[0];

  assert.isDefined(first);
  view.snapshot.models = Array.from({ length: 11 }, (_, index) => ({ ...first, id: `model-${index}` }));
  view.snapshot.total = 11;

  const button = (name: string) => getByRole(view.root, 'button', name);

  await vi.advanceTimersByTimeAsync(20);

  button('Siguiente').click();

  await vi.advanceTimersByTimeAsync(20);

  button('Siguiente').click();

  await vi.advanceTimersByTimeAsync(20);

  expect(button('Cargar model-10')).toBeDefined();

  view.activity.loaded = ['model-10'];

  await vi.advanceTimersByTimeAsync(5000);

  expect(button('Cargar model-9')).toBeDefined();
  expect(getByRole(view.root, 'status').textContent).toBe('Página 3 de 3');

  view.snapshot.models.length = 10;
  view.snapshot.total = 10;
  view.activity.loaded = [];

  button('Actualizar').click();

  await vi.advanceTimersByTimeAsync(20);

  expect(getByRole(view.root, 'status').textContent).toBe('Página 2 de 2');
  expect(button('Cargar model-9')).toBeDefined();

  view.snapshot.models.length = 5;
  view.snapshot.total = 5;

  button('Actualizar').click();

  await vi.advanceTimersByTimeAsync(20);

  expect(queryAllByRole(view.root, 'button', 'Siguiente')).toHaveLength(0);
  expect(queryAllByRole(view.root, 'button', 'Anterior')).toHaveLength(0);
  expect(button('Cargar model-0')).toBeDefined();
  expect(button('Cargar model-4')).toBeDefined();
});

it('moves busy and resident models first without losing full names or server order within groups', async () => {
  vi.useFakeTimers();

  const view = setup();
  const first = view.snapshot.models[0];
  const long = 'mlx-community/Long-Model-Name-With-Many-Parts-And-A-Quantization-Suffix-4bit';

  assert.isDefined(first);

  view.snapshot.models = [
    { ...first, id: 'disk' },
    { ...first, id: long, loaded: true },
    { ...first, id: 'alpha' },
    { ...first, id: 'busy', loaded: true },
  ];

  view.activity.models = [{
    active: 1,
    elapsed: 1,
    generated: 5,
    generating: 1,
    id: 'busy',
    prefilling: 0,
    prompt: 10,
    speed: 5,
    waiting: 0,
  }];

  view.activity.active = 1;

  await vi.advanceTimersByTimeAsync(20);

  expect(modelActions(view.root)).toEqual(['Liberar busy', `Liberar ${long}`, 'Cargar disk', 'Cargar alpha']);
  expect(view.root.textContent).toContain(long);

  view.activity.models = [];
  view.activity.active = 0;
  view.activity.loaded = ['alpha', long];

  await vi.advanceTimersByTimeAsync(1000);

  expect(modelActions(view.root)).toEqual([`Liberar ${long}`, 'Liberar alpha', 'Cargar disk', 'Cargar busy']);
});

it('shows generation, request details and the queue on the resident model', async () => {
  const view = setup();

  view.activity.active = 1;
  view.activity.loaded = ['alpha'];

  view.activity.models = [{
    active: 1,
    elapsed: 12,
    generated: 584,
    generating: 1,
    id: 'alpha',
    prefilling: 0,
    prompt: 2048,
    speed: 48.6,
    waiting: 0,
  }];

  await flush();

  expect(view.root.textContent).toContain('Generando');
  expect(view.root.textContent).toContain('48,6 tok/s');
  expect(view.root.textContent).toContain('584 tokens');
  expect(view.root.textContent).toContain('Ver actividad');
  expect(view.root.textContent).toContain('Activas: 1');
  expect(getByRole(view.root, 'button', 'Liberar alpha').hasAttribute('disabled')).toBe(true);
});

it('combines simultaneous generation rates and marks incomplete measurements as unavailable', async () => {
  vi.useFakeTimers();

  const view = setup();

  const model = {
    active: 1,
    elapsed: 3,
    generated: 60,
    generating: 1,
    id: 'alpha',
    prefilling: 0,
    prompt: 100,
    speed: 20,
    waiting: 0,
  };

  view.activity.active = 2;
  view.activity.models = [model, { ...model, id: 'beta', speed: 10 }];
  await vi.advanceTimersByTimeAsync(20);

  const graph = getByRole(view.root, 'group', 'Generación del servidor en los últimos 60 segundos');

  expect(graph.textContent).toContain('30 tok/s');
  expect(graph.textContent).toContain('Pico 30 tok/s');

  view.activity.models = [model, { ...model, id: 'beta', speed: null }];

  await vi.advanceTimersByTimeAsync(1000);

  expect(graph.textContent).toContain('Sin datos');
  view.activity.models = [model];

  await vi.advanceTimersByTimeAsync(1000);

  expect(graph.textContent).toContain('Sin datos');
  view.activity.models = [{ ...model, active: 2, generating: 0, prefilling: 2, speed: null }];

  await vi.advanceTimersByTimeAsync(1000);

  expect(graph.textContent).toContain('0 tok/s');
  expect(graph.textContent).not.toContain('En reposo');

  view.activity.active = 0;
  view.activity.waiting = 1;
  view.activity.models = [];

  await vi.advanceTimersByTimeAsync(1000);

  expect(graph.textContent).toContain('En cola');
});

it('scales the output axis above the measured peak and translates the chart in place', async () => {
  const view = setup();

  view.activity.average = null;
  view.activity.active = 1;

  view.activity.models = [{
    active: 1,
    elapsed: 1,
    generated: 97,
    generating: 1,
    id: 'alpha',
    prefilling: 0,
    prompt: 100,
    speed: 97.5,
    waiting: 0,
  }];

  await flush();

  const graph = getByRole(view.root, 'group', 'Generación del servidor en los últimos 60 segundos');

  expect(graph.textContent).toContain('Pico 97,5 tok/s');
  expect(graph.textContent).toContain('100');
  view.state.locale('en-US');

  await flush();

  expect(getByRole(view.root, 'group', 'Server output over the last 60 seconds')).toBe(graph);
  expect(graph.textContent).toContain('Peak 97.5 tok/s');
});

it('keeps the idle graph visible with an empty inventory', async () => {
  const view = setup();

  view.snapshot.models = [];
  view.snapshot.total = 0;

  await flush();

  expect(view.root.textContent).toContain('No se encontraron modelos');
  expect(view.root.textContent).toContain('0 de 0 en memoria');
  expect(view.root.textContent).toContain('En reposo');
  expect(view.root.textContent).toContain('0 tok/s');
});

it('shows only the detailed Work Status view, retaining averages for a restricted key', async () => {
  const view = setup(false, true);

  view.activity.detailError = 'forbidden';
  view.activity.memory = 16 * 2 ** 30;
  view.activity.limit = 32 * 2 ** 30;

  await flush();

  expect(view.root.textContent).toContain('45,8 tok/s');
  expect(view.root.textContent).toContain('Sin datos');
  expect(view.root.textContent).toContain('16,0 GiB');
  expect(view.root.textContent).toContain('acceso de administrador');
  expect(view.root.textContent).not.toContain('Configuración');
  expect(view.state.polls).toBe(1);
});

it('drops the confirmation if a model loads elsewhere and stops polling outside Models', async () => {
  vi.useFakeTimers();

  onTestFinished(() => {
    vi.useRealTimers();
  });

  const view = setup();

  await vi.advanceTimersByTimeAsync(20);
  getByRole(view.root, 'button', 'Cargar alpha').click();
  await vi.advanceTimersByTimeAsync(20);
  expect(view.root.textContent).toContain('¿Cargar alpha');
  view.activity.loaded = ['alpha'];
  await vi.advanceTimersByTimeAsync(5000);
  expect(view.state.polls).toBe(2);
  expect(view.root.textContent).not.toContain('¿Liberar');
  expect(getByRole(view.root, 'button', 'Liberar alpha').hasAttribute('disabled')).toBe(false);
  expect(view.commands).toEqual([]);
  getByRole(view.root, 'tab', 'Servidor').click();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(view.state.polls).toBe(2);
});

it('updates the Work Status speed each second and clears live values on idle', async () => {
  vi.useFakeTimers();

  onTestFinished(() => {
    vi.useRealTimers();
  });

  const view = setup(false, true);

  view.activity.active = 1;
  view.activity.loaded = ['alpha'];

  view.activity.models = [{
    active: 1,
    elapsed: 12,
    generated: 584,
    generating: 1,
    id: 'alpha',
    prefilling: 0,
    prompt: 2048,
    speed: 48.6,
    waiting: 0,
  }];

  await vi.advanceTimersByTimeAsync(20);
  expect(view.root.textContent).toContain('48,6 tok/s');

  view.activity.models = view.activity.models.map((item) => ({ ...item, speed: 42.1 }));

  await vi.advanceTimersByTimeAsync(1000);

  expect(view.root.textContent).toContain('42,1 tok/s');

  view.activity.active = 0;
  view.activity.models = [];

  await vi.advanceTimersByTimeAsync(1000);

  expect(view.root.textContent).toContain('En reposo');
  expect(view.root.textContent).not.toContain('42,1 tok/s');
  expect(view.root.textContent).toContain('0 tok/s');
  expect(view.root.textContent).toContain('Pico 48,6 tok/s');
  expect(view.root.textContent).toContain('Generación media');

  await vi.advanceTimersByTimeAsync(4000);

  expect(view.state.polls).toBe(3);

  await vi.advanceTimersByTimeAsync(60_000);

  expect(view.root.textContent).toContain('Pico 0 tok/s');
  expect(view.root.textContent).toContain('En reposo');
});

it('starts on settings, requires HTTP consent and confirms deletion of the last server', async () => {
  const view = setup(true);

  await flush();

  expect(getByRole(view.root, 'tab', 'Configuración').getAttribute('aria-selected')).toBe('true');
  view.fill('Nombre', 'Studio');
  view.fill('Dirección de oMLX', 'http://studio.test:8765/');
  view.fill('Clave de API', 'demo-key');

  await flush();

  getByRole(view.root, 'button', 'Guardar').click();

  await flush();

  expect(view.saved).toHaveLength(0);
  expect(view.root.textContent).toContain('marca la casilla de autorización');
  view.field('Permitir HTTP sin cifrar').click();

  await flush();

  getByRole(view.root, 'button', 'Guardar').click();

  await flush();

  expect(view.saved).toEqual([{ allowHttp: true, apiKey: 'demo-key', name: 'Studio', origin: 'http://studio.test:8765' }]);
  expect(view.root.textContent).toContain('studio.test:8765');
  getByRole(view.root, 'tab', 'Configuración').click();

  await flush();

  getByRole(view.root, 'button', 'Eliminar Studio').click();

  await flush();

  expect(view.servers).toHaveLength(1);
  getByRole(view.root, 'button', 'Eliminar').click();

  await flush();

  expect(view.servers).toHaveLength(0);
  expect(view.field('Nombre').value).toBe('');
});

it('leaves saved keys out of the form and requires a new key or explicit removal on origin change', async () => {
  const view = setup();

  await flush();

  getByRole(view.root, 'tab', 'Configuración').click();

  await flush();

  getByRole(view.root, 'button', 'Editar Mac').click();

  await flush();

  expect(view.field('Clave de API').value).toBe('');
  view.fill('Dirección de oMLX', 'https://desk.test');

  await flush();

  getByRole(view.root, 'button', 'Guardar').click();

  await flush();

  expect(view.saved).toHaveLength(0);
  view.field('Quitar la clave guardada').click();

  await flush();

  getByRole(view.root, 'button', 'Guardar').click();

  await flush();

  expect(view.saved).toEqual([{
    allowHttp: false,
    apiKey: null,
    name: 'Mac',
    origin: 'https://desk.test',
    target: { id: 1, revision: 1 },
  }]);
});

it('keeps the newly added server active when an older snapshot finishes late', async () => {
  const view = setup();
  const gate = Promise.withResolvers<void>();

  view.state.first = gate.promise;

  await flush();

  getByRole(view.root, 'tab', 'Configuración').click();

  await flush();

  getByRole(view.root, 'button', 'Añadir servidor').click();

  await flush();

  view.fill('Nombre', 'Second');
  view.fill('Dirección de oMLX', 'https://second.test');

  await flush();

  getByRole(view.root, 'button', 'Guardar').click();

  await flush();

  expect(view.root.textContent).toContain('second.test');
  gate.resolve();

  await flush();

  expect(view.root.textContent).not.toContain('example.test');
  getByRole(view.root, 'tab', 'Servidor').click();

  await flush();

  expect(view.root.textContent).toContain('Second');
  expect(view.root.textContent).toContain('second.test');
});

it('confirms a single load inline, cancels without writing and reconciles the pending job', async () => {
  const view = setup();

  await flush();

  getByRole(view.root, 'button', 'Cargar alpha').click();

  await flush();

  expect(view.root.textContent).toContain('¿Cargar alpha en https://example.test?');
  getByRole(view.root, 'button', 'Cancelar').click();

  await flush();

  expect(view.commands).toEqual([]);
  getByRole(view.root, 'button', 'Cargar alpha').click();

  await flush();

  getByRole(view.root, 'button', 'Cargar').click();

  await flush();

  expect(view.commands).toEqual([{ action: 'load', id: 'alpha', origin: view.snapshot.origin }]);
  expect(view.root.textContent).toContain('Esperando a oMLX');
  expect(getByRole(view.root, 'button', 'Cargar alpha').hasAttribute('disabled')).toBe(true);
  view.snapshot.models = view.snapshot.models.map((m) => ({ ...m, loaded: true }));
  view.snapshot.loaded = 1;

  const [input] = view.commands;

  assert.isDefined(input);
  view.snapshot.job = { command: input, error: null, jobId: 'test', status: 'done' };
  getByRole(view.root, 'button', 'Actualizar').click();

  await flush();

  expect(view.root.textContent).toContain('Se cargó alpha');
  expect(getByRole(view.root, 'button', 'Liberar alpha').hasAttribute('disabled')).toBe(false);
});

it('switches servers from settings cards and translates the active connection without remounting', async () => {
  const view = setup();

  await flush();

  expect(queryAllByRole(view.root, 'button', 'Servidor activo')).toHaveLength(0);
  expect(view.root.textContent).toContain('Mac');
  view.servers.push({ hasKey: true, id: 2, name: 'Enfield', origin: 'https://second.test', revision: 1 });
  getByRole(view.root, 'button', 'Actualizar').click();

  await flush();

  getByRole(view.root, 'tab', 'Configuración').click();

  await flush();

  const group = getByRole(view.root, 'radiogroup', 'Servidor activo');
  const first = getByLabelText(group, 'Mac · https://example.test', 'radio');
  const second = getByLabelText(group, 'Enfield · https://second.test', 'radio');

  expect(first.checked).toBe(true);
  expect(second.checked).toBe(false);
  getByRole(group, 'button', 'Eliminar Mac').click();

  await flush();

  second.click();

  await flush();

  expect(first.checked).toBe(false);
  expect(second.checked).toBe(true);
  expect(queryAllByRole(group, 'button', 'Eliminar')).toHaveLength(0);
  expect(view.saved).toEqual([]);
  getByRole(view.root, 'tab', 'Servidor').click();

  await flush();

  expect(view.root.textContent).toContain('Enfield');
  expect(view.root.textContent).toContain('second.test');
  expect(view.root.textContent).not.toContain('example.test');
  view.state.locale('en-US');

  await flush();

  expect(view.root.textContent).toContain('Connection');
  expect(view.root.textContent).toContain('Enfield');
});

it('marks the previous list stale and blocks changes on transport failure', async () => {
  const view = setup();

  await flush();

  view.state.fail = true;
  getByRole(view.root, 'button', 'Actualizar').click();

  await flush();

  expect(view.root.textContent).toContain('Último estado conocido');
  expect(getByRole(view.root, 'button', 'Cargar alpha').hasAttribute('disabled')).toBe(true);
  expect(view.commands).toEqual([]);
});

it('retains stale inventory only for transient read errors and drops it on authentication failure', async () => {
  const view = setup();

  await flush();

  view.snapshot.models = [];
  view.snapshot.inventoryError = 'timeout';
  getByRole(view.root, 'button', 'Actualizar').click();

  await flush();

  expect(view.root.textContent).toContain('Último estado conocido');
  expect(getByRole(view.root, 'button', 'Cargar alpha').hasAttribute('disabled')).toBe(true);
  view.snapshot.inventoryError = 'unauthorized';
  getByRole(view.root, 'button', 'Actualizar').click();

  await flush();

  expect(view.root.textContent).toContain('oMLX rechazó la clave');
  expect(view.root.textContent).not.toContain('alpha');
});

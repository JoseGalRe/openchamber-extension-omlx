# openchamber-extension-omlx

[![release](https://img.shields.io/github/v/release/JoseGalRe/openchamber-extension-omlx?label=release)](https://github.com/JoseGalRe/openchamber-extension-omlx/releases/latest)
[![npm](https://img.shields.io/npm/v/@josegalre/openchamber-extension-omlx?label=npm)](https://www.npmjs.com/package/@josegalre/openchamber-extension-omlx)
[![Monthly npm downloads](https://img.shields.io/npm/dm/@josegalre/openchamber-extension-omlx?label=npm%20downloads)](https://www.npmjs.com/package/@josegalre/openchamber-extension-omlx)
[![GitHub release downloads](https://img.shields.io/github/downloads/JoseGalRe/openchamber-extension-omlx/total?label=release%20downloads)](https://github.com/JoseGalRe/openchamber-extension-omlx/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/JoseGalRe/openchamber-extension-omlx/ci.yml?branch=main&label=CI)](https://github.com/JoseGalRe/openchamber-extension-omlx/actions/workflows/ci.yml)
[![license](https://img.shields.io/github/license/JoseGalRe/openchamber-extension-omlx)](LICENSE)

[![Quality Gate](https://sonarcloud.io/api/project_badges/measure?project=JoseGalRe_openchamber-extension-omlx&metric=alert_status)](https://sonarcloud.io/project/overview?id=JoseGalRe_openchamber-extension-omlx)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=JoseGalRe_openchamber-extension-omlx&metric=coverage)](https://sonarcloud.io/component_measures?id=JoseGalRe_openchamber-extension-omlx&metric=coverage)
[![Maintainability](https://sonarcloud.io/api/project_badges/measure?project=JoseGalRe_openchamber-extension-omlx&metric=sqale_rating)](https://sonarcloud.io/component_measures?id=JoseGalRe_openchamber-extension-omlx&metric=sqale_rating)
[![Reliability](https://sonarcloud.io/api/project_badges/measure?project=JoseGalRe_openchamber-extension-omlx&metric=reliability_rating)](https://sonarcloud.io/component_measures?id=JoseGalRe_openchamber-extension-omlx&metric=reliability_rating)
[![Security](https://sonarcloud.io/api/project_badges/measure?project=JoseGalRe_openchamber-extension-omlx&metric=security_rating)](https://sonarcloud.io/component_measures?id=JoseGalRe_openchamber-extension-omlx&metric=security_rating)

Chat with models on your own oMLX servers, manage which models stay in memory from the oMLX panel,
and follow generation in Work Status. The local service saves a model catalog. The bundled OpenCode V2
plugin reads that catalog and sends chat requests directly to the selected oMLX server.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/JoseGalRe/openchamber-extension-omlx/main/docs/assets/architecture-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/JoseGalRe/openchamber-extension-omlx/main/docs/assets/architecture-light.svg" />
    <img src="https://raw.githubusercontent.com/JoseGalRe/openchamber-extension-omlx/main/docs/assets/architecture-dark.svg" width="100%" alt="The OpenChamber service manages models and saves a local catalog. The OpenCode plugin reads it and chats directly with the selected oMLX server." />
  </picture>
</p>

## Install

1. Start oMLX on a machine that both the OpenChamber server and OpenCode can reach.
2. In OpenChamber 2.10.2 or later, open **Settings → Extensions** and add this Git URL for update notifications:

   ```text
   https://github.com/JoseGalRe/openchamber-extension-omlx.git#stable
   ```

   `stable` contains the unpacked release ZIP. Choose **Check for updates** and **Update** to install a newer
   version. The `main` branch contains the source and needs a build.

3. Allow the local service and **Add a plugin to OpenCode**.
4. Open the **oMLX** panel and save your first server in **Settings**.

For a manual install, use the [release ZIP](https://github.com/JoseGalRe/openchamber-extension-omlx/releases/latest),
its URL, a local build (`pnpm run zip`) or the unpacked npm package `@josegalre/openchamber-extension-omlx`.
ZIP and folder installs need manual updates. Replace the existing extension to preserve its data.
See the [changelog](CHANGELOG.md) for release notes.

## The panel

The side panel and the full page share the same controls. These screenshots use simulated servers,
models and activity. Select an image to see it at full size.

**Models** shows what is generating and what is on disk. **Server** shows the selected connection,
memory usage and diagnostics.

<p align="center">
  <a href="https://raw.githubusercontent.com/JoseGalRe/openchamber-extension-omlx/main/docs/assets/models.png">
    <img src="https://raw.githubusercontent.com/JoseGalRe/openchamber-extension-omlx/main/docs/assets/models.png" width="49%" alt="Models: Studio generating at 48.6 tokens per second, with two models in memory and one on disk." />
  </a>
  <a href="https://raw.githubusercontent.com/JoseGalRe/openchamber-extension-omlx/main/docs/assets/server.png">
    <img src="https://raw.githubusercontent.com/JoseGalRe/openchamber-extension-omlx/main/docs/assets/server.png" width="49%" alt="Server: Studio connected over HTTPS, using 26 of 48 GiB for models." />
  </a>
</p>

<details>
<summary>Show more screenshots: model settings, diagnostics and Work Status</summary>

Open the gear next to a model to adjust generation and token limits. Expand **Reasoning** and
**Capabilities and diagnostics** to review the model's options and test streaming tools.

<p align="center">
  <a href="https://raw.githubusercontent.com/JoseGalRe/openchamber-extension-omlx/main/docs/assets/model-generation.png">
    <img src="https://raw.githubusercontent.com/JoseGalRe/openchamber-extension-omlx/main/docs/assets/model-generation.png" width="49%" alt="Demo-Vision-8B generation settings with a local context of 16,384 tokens and an output limit of 4,096." />
  </a>
  <a href="https://raw.githubusercontent.com/JoseGalRe/openchamber-extension-omlx/main/docs/assets/model-diagnostics.png">
    <img src="https://raw.githubusercontent.com/JoseGalRe/openchamber-extension-omlx/main/docs/assets/model-diagnostics.png" width="49%" alt="Demo-Vision-8B with medium reasoning effort, image input and verified streaming tools." />
  </a>
</p>

**Settings** selects one server for the panel. **Work Status** keeps showing every saved server.

<p align="center">
  <a href="https://raw.githubusercontent.com/JoseGalRe/openchamber-extension-omlx/main/docs/assets/settings.png">
    <img src="https://raw.githubusercontent.com/JoseGalRe/openchamber-extension-omlx/main/docs/assets/settings.png" width="49%" alt="Settings: Studio selected, with Lab available as a second server." />
  </a>
  <a href="https://raw.githubusercontent.com/JoseGalRe/openchamber-extension-omlx/main/docs/assets/work-status.png">
    <img src="https://raw.githubusercontent.com/JoseGalRe/openchamber-extension-omlx/main/docs/assets/work-status.png" width="49%" alt="Work Status with a live chart and a collapsed server showing its current speed." />
  </a>
</p>

</details>

### Connect a server

1. **Settings** opens on first use. Enter a name and an origin such as `https://studio.example.test:8765`, without
   `/v1`. Use a dedicated API key or leave it empty for public health and counts only. Use HTTPS to access
   OpenChamber itself. For a trusted HTTP-only oMLX endpoint, explicitly allow HTTP: the key travels in cleartext
   on that connection. The service refuses redirects.
2. **Save** opens Models for that server. Use **Settings → Add server** for additional origins. Select a
   server card in **Settings** to switch. Selection is local to each open panel; reopening selects the first
   saved server unless you open a specific server from Work Status. Each origin can appear once.
   Refresh to see changes made in another panel.
3. In **Settings**, edit the name, address or key, or remove a server after confirmation. A blank key preserves
   a saved one at the same address. To change the address, enter a replacement key or explicitly remove the old
   one. Removing a connection withdraws its automatic provider. oMLX and manually registered providers remain unchanged.

### Models and server resources

**Models** lists busy models in memory first, followed by idle models in memory and then models on disk.
Within each group the server's order is preserved. Use **Previous** and **Next** above the list to browse
five models at a time. The memory count covers the whole inventory. Long names take one line; hover over a name to see
the full identifier. Confirmations always show the complete identifier.
Select **Load** or **Unload**, verify the server and model, and
confirm inline. Loading can evict another model; unloading releases memory and leaves files on disk. The service
checks for active work before submitting a change. This check cannot prevent a concurrent request from a different
client. Pinned models cannot be unloaded here. Hidden models, helpers and IDs outside the supported simple
character set are read-only.

Expand **View activity** on a busy model to see requests, input and generated tokens, and elapsed time.
Simultaneous generations on one model contribute to a combined rate and token counts; elapsed time appears
for a single generation only. The chart above the inventory shows combined server output over the last
60 seconds. The dashed reference marks the server's average generation rate when available. The peak
covers the displayed minute. The chart stays visible at rest and distinguishes zero output from unavailable measurements.
The summary includes the queue, average generation and prefill rates, and cache efficiency.

**Server** shows connectivity, memory, and diagnostics. The service interprets oMLX 0.8.7 memory counters as bytes.
The service allows one change per server at a time. It keeps each latest job in memory, waits up to four minutes for an
upstream command and verifies residency afterwards. Closing the panel leaves an accepted operation running.
After an interrupted operation, check the oMLX dashboard and refresh before submitting another command.

### Usage

Open **Usage** to compare saved servers in the panel or full page. Each row shows the current output rate,
loaded model count, model memory, active requests and queue. A warning appears at 90% of the model memory
limit. Select a row to inspect its history and current requests. This selection leaves **Models** and
**Server** on their original connection. Use **Refresh** after editing connections in another window.

**Today** and **Yesterday** show hourly totals. **7 days** includes today and the previous six calendar
days. Dates follow the server clock. On a clock change, hourly labels use UTC to distinguish repeated hours.
Expand the interval or model breakdown to see generated tokens and request counts. The history also shows
input tokens, generation and prefill rates, and the percentage of input tokens served from cache.

History comes from `GET /admin/api/usage` on the selected server using the saved key. The extension keeps
no local history. Current periods refresh every minute while visible. If recording is disabled, access is
limited or a server is offline, the other rows remain available. **Current requests** is read-only and
includes concurrent generations without exposing request IDs or prompts.

## Work Status

Open **Work Status → oMLX** alongside the chat to monitor all saved servers at once. Each server shows
its own output rate, one-minute trace and peak, first generating model, memory and request counts,
including activity from other clients.
Click a server name or its chevron to collapse or expand its details. Collapsed cards keep showing current
activity and output speed. A dash means the speed is unavailable. OpenChamber remembers each choice on this
device when device storage is available. Hover over the server name to see its address.

Click elsewhere on a card to open **Models** for that server. If the connection has changed or been removed,
the panel opens **Settings** and warns you. Use **↻** beside the oMLX title to refresh the list.
Hosts without title controls show refresh inside the frame. A missing key or a failed read affects only that server.
Work Status runs up to four activity reads concurrently. The mobile panel supports monitoring in Models;
Work Status depends on host support.

Visible monitors read `/api/status` every second while busy and every five seconds when idle. They also
try `GET /admin/api/activity` with the saved key for per-model detail. If access is denied, the service
waits a minute before retrying that endpoint. Server averages and memory remain available with a key that
can read `/api/status`. No admin login or additional credentials are required for those metrics.

## Use oMLX in chat

1. Save a server with a key that permits model discovery and chat. On upgrade, select each previously saved
   server once to populate its catalog. Refresh after adding or deleting models in oMLX.
2. With the bundled OpenCode V2 plugin enabled, allow a few seconds for registration. Select
   a model under **oMLX - Server name** (for example, **oMLX - Studio**). The IDs remain
   `openchamber-omlx/<model-id>` for server 1, `openchamber-omlx-2/<model-id>` for server 2, and so on.
   Reserve these IDs for the plugin: OpenCode can merge configuration with the same ID at startup.
   Earlier manual exports (`omlx`, `omlx-2`, …) remain separate. The plugin keeps the default model unchanged
   and works with the panel closed.
3. The plugin runs inside OpenCode and needs read access to the same private SQLite file as the service.
   It uses `~/.config/openchamber/guest-data/omlx/omlx.sqlite`; for a custom data root, set `OPENCHAMBER_DATA_DIR`
   to the same absolute path in both processes. OpenCode needs direct network access to oMLX. If OpenChamber
   does not manage your OpenCode configuration, use **Add to global config** for the plugin on that machine.

The plugin checks the local database every three seconds. Only visible `llm` and `vlm` IDs common to
both model endpoints are eligible, independent of residency. Models identified as `vlm` by both endpoints
also accept images in chat. The plugin reads the saved key for each matching request, sends it only to the
saved `/v1/chat/completions` endpoint and refuses redirects.

### Chat settings

Select the server in **Settings**. In **Models**, open the gear next to a chat model, even if the model
is on disk. A dot marks customized settings or a draft. **Show in OpenCode** controls the automatic
provider. Hiding the last model removes that provider from the picker. Locally hidden models stay in
the inventory so you can make them visible again. Loading and unloading models works independently.

- **Local context** sets OpenCode's token budget for the conversation and response. The ceiling is the
  smaller of `max_model_len` and `max_context_window` when both are available. With neither, the plugin
  uses 8192 tokens. **Native** reports the model's original capacity for reference. For example, a model
  with 1,048,576 native tokens and a 524,288-token oMLX window can use 131,072 locally. Raising the
  server limit requires a separate change in oMLX. The plugin never sends `context` in the chat body.
- **Output tokens** sets `max_tokens` for a response. The dialog shows the server's output setting for
  reference. The local output limit, repetition window and reasoning budget must each fit the local
  context. Without an output override the plugin budgets a quarter of the local context, capped at 4096 tokens.

- Adjust temperature, Top P, Top K and Min P. Expand **Penalties**, **Reasoning**,
  **Advanced sampling** or **Stopping** for repetition controls, reasoning effort and budget, seed, XTC,
  n-gram controls and up to four stop sequences. Support for individual fields depends on the model and
  server.
- Leave a field empty to inherit defaults. Zero is an explicit value. Use **↶** to clear one override or
  **Inherit all** to clear all generation overrides. **Save** applies to the current server and model.
  **Discard** restores the saved values. Closing the dialog keeps a draft while you stay in **Models**.
  Save before leaving the tab or switching servers.
- The plugin applies the overrides to requests from the automatic provider. The settings are shared by
  users of this OpenChamber installation. Keep secrets out of stop sequences and other provider metadata.
  The extension leaves global oMLX settings and manual providers untouched.

### Verify tool support

Tools start disabled. Load the model and wait until the server is idle. Open the model's gear, expand
**Capabilities and diagnostics**, choose **Test tools** and confirm the server and model. This sends
up to two short streaming requests using a fixed test prompt and a synthetic tool result. The test runs
no external commands. A successful round trip enables tools for this model; a failed round trip disables
them. A canceled or timed-out test preserves the previous result. If verification fails, check the model's
chat template and retry when the server is free.
Normal tool calls run through OpenCode and its permission controls.

**Reasoning effort:** refresh each server after upgrading. The chat selector follows each model's
`reasoning_levels` from `/v1/models/status`. For example, a model may expose `off`, `auto`, `low`, `high` and
`xhigh` (Extra high). `auto` leaves oMLX's defaults in effect. The plugin offers no variants when the
server reports no controls. A variant selected in chat overrides the saved effort.

**Provider logo:** the extension manifest maps the first 128 server IDs for both automatic and manual providers to the
theme-aware oMLX icon. OpenChamber allows 256 exact logo IDs. Higher IDs still work with the host fallback.
A custom icon or uploaded logo in OpenChamber takes precedence.

## Storage, privacy and upgrades

The Node service uses `node:sqlite` in `OPENCHAMBER_SERVICE_DATA_DIR/omlx.sqlite` (normally
`~/.config/openchamber/guest-data/omlx/omlx.sqlite`). All panels on that OpenChamber installation share the
server list. Keys are stored **unencrypted** in the private database (POSIX mode `0600`). Protect the service
directory and backups. The panel receives only the presence of a saved key. Uninstalling deletes the service
data; revoke unused credentials separately.

On first database initialization a valid, owner-only `connection.json` is imported once. The original file
remains for rollback; subsequent edits to it have no effect. If initialization fails, check permissions, fix
or move the invalid file and refresh. After verifying the import, secure or remove the old copy separately.
Downgrading to the file-based version uses only that file and cannot read subsequent SQLite changes.

The service upgrades SQLite schemas 1 and 2 to schema 3 in one transaction. It preserves existing server
IDs, revisions, keys and catalogs and stores chat preferences separately from refreshed inventories.
Changing a server's origin clears its chat preferences and tool checks. Back up the private database with
the service stopped before upgrading. To roll back to 0.2.0, restore its schema 2 backup and matching plugin.

## Development

Use the Node.js and pnpm versions in `package.json`. Install with `pnpm install --frozen-lockfile`.

- `pnpm build` bundles the service, the provider plugin and both Solid frames.
- `pnpm run zip` builds an installable archive in `dist/`. The ZIP and npm package include the extension icon.
  The README loads screenshots and diagrams from GitHub's `main` branch.
- `pnpm ready` runs static analysis, spelling, packaging and tests with coverage.

### oMLX API

`src/omlx/api/` groups the operations in use by their OpenAPI tag. Untagged routes live under `default/`;
`admin/activity/` and `admin/usage/` cover live requests and calendar history. `createApi(connection, signal)` binds the
service calls to one stored origin. `src/omlx/client/` combines the results and checks model residency before
and after a change. The OpenCode plugin imports `default/chat/` directly to preserve streaming and cancellation.

When adding an operation, check `/openapi.json` on the target version for the method, path, parameters and
request schema. Put the Zod schema and its types together in the corresponding group and test the operation
against `tests/fixtures/fake-omlx/`. For these operations oMLX 0.8.7 publishes empty success schemas (`{}`).
Validate the response fields the extension consumes and verify their units and permissions independently.

## License

[MIT](LICENSE).

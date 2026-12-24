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
its URL, a local build (`pnpm run zip`) or an unpacked npm package. Starting with 0.5.0,
[`openchamber-extension-omlx`](https://www.npmjs.com/package/openchamber-extension-omlx) and
[`@josegalre/openchamber-extension-omlx`](https://www.npmjs.com/package/@josegalre/openchamber-extension-omlx)
contain the same extension. Install either one. Both use the `omlx` extension ID.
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
client. Pinned models cannot be unloaded here. Hidden models cannot be loaded or unloaded here.
Helpers and IDs outside the supported simple character set are read-only.

When the server has hidden models, **Visible** and **Hidden** filter the inventory before pagination.
Use the gear on a chat model and choose **oMLX server → Show in oMLX** to review a catalog change.
Hiding affects all clients. It does not revoke access by ID, unload the model, or erase local OpenCode
preferences. Choose another server default before hiding the current one. To restore a hidden model,
open **Models → Hidden**, select its gear and turn **Show in oMLX** back on. The service checks the
public catalog and refreshes the plugin catalog independently of the dialog. If verification fails,
refresh Models to reconcile the catalog before making another change.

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

### Model settings on the server

In **Models**, open a chat model's gear and choose **oMLX server**. This tab uses the saved key to
read administrative settings on demand. With oMLX 0.8.8, use the main API key for administrative
access. If access is denied, you can still use the **OpenCode** tab for local preferences.

- Set the API alias, pin the model in memory, or change the default model for all clients. Removing an
  alias restores the original ID in the public catalog. OpenCode keeps its local settings under that ID.
- Set the idle timeout in whole seconds. Leave it blank to inherit the server timeout. Pinned models
  ignore this timeout. Unpinning or shortening it can make an idle model eligible for unloading.
- **Review changes** shows the old and new values. **Apply to server** checks the model, active and
  queued work, loading and benchmarks again, then sends only the changed fields. Another client can
  still change the server between the check and the update.
- The service reads back the settings and residency without replaying the update. If the outcome is
  uncertain, refresh before making another change. **Previous settings** keeps the comparison in the
  open dialog. To undo a change, enter the old values and review them again. To restore a different
  default model, select it in that model's settings. Closing the dialog discards unsaved server edits.

#### Context and generation

Expand **Context and output** below the active profile to set the model's context window and output
budget in tokens. The native capacity comes from the model configuration when available. The effective
limit can be lower, for example when the loaded engine has a smaller memory budget.

Expand **Generation** for temperature, Top P, Top K, Min P, repetition and presence penalties. Use
the reset beside a value to inherit that setting, or **Inherit context and generation** to clear all
eight overrides. Review the differences before applying. oMLX may update the active profile or clear
its selection. Settings outside the supported ranges remain editable in oMLX.

These defaults apply to all clients. The extension refreshes the catalog after token limit changes.
OpenCode keeps its local overrides. Check them after reducing the context window.

#### Tools and reasoning

In **oMLX server**, expand **Tools** to limit tokens per tool result. Longer results can be truncated.
Clear the field to inherit the server limit. This setting leaves local tool support and diagnostics unchanged.

Expand **Reasoning** to override the template default, set a token budget or control caching. These
controls require a detected reasoning switch. **Keep reasoning in history** also requires template
support. **Automatic** follows the template, but a positive budget can enable reasoning. Turning off an
active limit clears its budget. Review both changes before applying. Individual requests can override the
server defaults. The extension verifies the saved settings without running inference.

#### DFlash and DFlash2

Expand **DFlash acceleration** in **oMLX server**. Choose a draft checkpoint trained for the selected
model. The service lists only hidden checkpoints that oMLX identifies as DFlash drafts, including
DFlash2. Hide the draft in oMLX first to keep it out of chat. The panel receives model IDs only.
Target support alone cannot confirm that a particular pair will load.

- Set quantization at load time (2, 4 or 8 bits, or none) and adaptive or fixed verification.
  **Advanced parameters** offers groups of 32, 64 or 128 weights and automatic, 4 or 8 token blocks.
  oMLX can limit the block size to match the checkpoint. Other draft settings are left untouched.
- Review DFlash separately from alias, pinning and timeouts. oMLX may update the active profile or
  clear its selection. Even a single changed DFlash field can unload the model. A pinned model is
  reloaded by oMLX. Otherwise use **Models** to load it again when ready.
- The service rechecks the hidden draft mapping, model state and activity, then verifies saved values
  and residency. A pinned reload also needs confirmation from oMLX and no reported draft error.
  A deferred or uncertain reload requires a fresh read. The extension never runs a test prompt here.
  **Previous settings** shows the values to restore while the dialog stays open.

#### Other engine optimizations

Manage the following options in oMLX. The compatibility checks below apply to oMLX 0.8.8.
Changing an active engine setting can unload a resident model. Check that the server is idle,
record the current values and check residency again after the change. A pinned model may reload
automatically. Compatibility alone cannot predict throughput or memory savings.

- **Lightning MTP:** check the model's MTP compatibility and supported draft depth. Disable DFlash
  first. Only some model families can combine MTP with expert offloading.
- **VLM MTP:** requires a compatible installed draft. It conflicts with DFlash, SpecPrefill,
  Lightning MTP and KV cache compression.
- **TurboQuant KV:** check the checkpoint format and the supported compression scheme and bit depth.
  A recipe can skip compression on incompatible checkpoints. Disable VLM MTP before enabling it.
- **MoE expert offloading:** check model support and the fraction of experts to keep resident.
  Check MTP compatibility separately. LoRA and float16 activation settings can prevent offloading.
- **LoRA:** choose an installed adapter for the target model. It changes model output and conflicts
  with DFlash, VLM MTP, ANE prefill and MoE expert offloading.
- **ANE prefill:** check which backend oMLX reports for the model. Layer fractions and sequence
  settings depend on that backend. Check for conflicts with LoRA and A8 prefill before enabling it.

#### Profiles and templates

Choose **Manage profiles** on the **oMLX server** tab. Profiles belong to the selected model. Templates
are shared across that server. The editor supports temperature, output tokens, Top P, Top K, Min P,
repetition and presence penalties. New entries start with these values from the model. Use a unique
identifier for each entry in its collection. You can edit the display name later.

- Creating, duplicating or editing an entry saves it without applying it. **Compare** shows how the
  model would change. Values missing from the selected entry return to inherited defaults on application.
  Save the current values as a separate profile first if you want to switch back.
- Applying a template creates or replaces a linked profile. To protect a customized copy, the editor
  requires an independent profile with the same display name and settings before replacement. Use
  **Duplicate linked profile**, supply a new identifier, save, then compare and confirm again.
- Entries with unsupported settings, profiles exposed as models, and linked profiles with descriptions
  are read-only. Application is blocked if it could clear unrepresented settings or the server's list of
  universal fields has changed. Manage these configurations in oMLX.
- Deleting an active profile keeps its settings on the model. Deleting a template breaks its links across
  the server and preserves existing copies. Each write checks the reviewed revision and server activity,
  then reads the affected collections and model again.

#### Recipes and restoring defaults

On **oMLX server**, finish or discard pending edits first. Both operations affect all clients.
The extension enables writes for the oMLX 0.8.8 snapshot contract only.

- Expand **Recipes** below the active profile. Paste a complete `omlx-recipe:1:` code and choose
  **Analyze recipe**. The service decodes it locally with size limits. Review every difference:
  omitted sampling, context and reasoning budget fields can return to defaults. Tool result limits,
  history and cache overrides survive unless the recipe specifies them. The active profile may
  change or lose its selection. **Cancel** keeps the pasted text in the open editor.
- Expand **Restore defaults** at the bottom and choose **Review reset**. oMLX uses the model's
  recommended sampling values and clears its context override, alias, pin, timeout, active profile
  and explicitly saved default selection. A runtime fallback default can remain selected.
  Clients using an alias may need the canonical model ID. Saved profiles remain available.
- Previewing never writes. The extension blocks replacements it cannot fully show and restore,
  including active engine optimizations, unsupported recipe fields and resets that would erase
  custom metadata. Use oMLX directly for these cases. A reset also requires readable recommendations.
- Confirm only after reviewing the old values. The service checks the preview again, checks activity,
  sends one request and reads the model back. OpenCode preferences stay saved. Check them against
  any smaller context limit. To recover, use **Previous settings** before closing the dialog, re-enter
  the old values and reapply the previous profile if needed. The extension does not save recipe text.

### Library

**Library** uses the server selected in **Settings**. It requires administrative access to oMLX.
The controls follow the downloader APIs in oMLX 0.8.8. Catalog, Downloads and Disk show five entries per page.

- **Catalog** starts with memory-based recommendations. Choose Hugging Face or, when enabled on the server,
  ModelScope. Enter a query to search. Hugging Face supports size and parameter filters and GGUF file choices.
  A quantization label comes from the repository or file name. Weight size is a rough memory estimate; leave
  room for context and concurrent requests. Review the destination, transfer size and reported free space
  before confirming. The server downloads the files using its own access to the source.
- **Downloads** reads the server's tasks whenever you open it. Closing the panel leaves transfers running.
  Cancel an active task, retry a failed or cancelled transfer or remove a finished task from history.
  Removing a history entry leaves the model files in place. If the connection drops, check the task list
  before trying again. Transfer completion and model availability are separate: check **Disk** and **Models**.
- **Disk** lists installed files and identifies auxiliary and protected models. Check for updates to repositories
  that the Hugging Face downloader can verify. Review the changed files before downloading an update.
  **Rediscover** rereads model settings and can load pinned models. **Delete files** permanently removes
  an eligible model and its server settings. To release memory while keeping the files, use **Models**.
  Release a resident model and remove default or pinned status before deleting it.

### Usage

Open **Usage** to compare saved servers in the panel or full page. Each row shows the current output rate,
loaded model count, model memory, active requests and queue. A warning appears at 90% of the model memory
limit. Select a row to inspect its history and current requests. This selection leaves **Models**, **Library**
and **Server** on their original connection. Use **Refresh** after editing connections in another window.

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
is on disk. The **OpenCode** tab opens first. A dot marks customized local settings or a draft.
**Show in OpenCode** controls the automatic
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
  Saving in this tab leaves oMLX server settings and manual providers untouched.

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
`admin/activity/` and `admin/usage/` cover live requests and calendar history. `admin/policy/` covers
`GET /admin/api/models`, benchmark checks and `PUT /admin/api/models/{model_id}/settings`.
`admin/profiles/` validates the snapshot field list, model profiles and server templates.
`admin/acceleration/` resolves hidden draft IDs privately and checks DFlash reloads.
`admin/library/` validates `/admin/api/hf/` and `/admin/api/ms/` responses, checks eligibility before
mutations and verifies results. Explicit rediscovery uses `POST /admin/api/reload`.
`admin/replacement/` validates recipes and reads `GET /admin/api/models/{model_id}/generation_config`
for reset previews. Confirmed replacements use `POST /admin/api/models/{model_id}/settings/recipe`
or `POST /admin/api/models/{model_id}/settings/reset`.
`createApi(connection, signal)` binds the
service calls to one stored origin. `src/omlx/client/` combines the results and checks model residency before
and after a change. The OpenCode plugin imports `default/chat/` directly to preserve streaming and cancellation.

When adding an operation, check `/openapi.json` on the target version for the method, path, parameters and
request schema. Put the Zod schema and its types together in the corresponding group and test the operation
against `tests/fixtures/fake-omlx/`. For these operations oMLX 0.8.7 publishes empty success schemas (`{}`).
Validate the response fields the extension consumes and verify their units and permissions independently.

## License

[MIT](LICENSE).

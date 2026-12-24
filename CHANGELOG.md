# openchamber-omlx

## 0.6.0

### Minor Changes

- Open **Library** to manage files on the server selected in **Settings**. Library requires
  administrative access and uses the downloader APIs in oMLX 0.8.8.
- Search Hugging Face and, when available, ModelScope. Browse recommendations based on server memory,
  filter Hugging Face results by size and parameter count, and review GGUF variants before downloading.
  Check the estimated weight memory and available disk space when the server reports them.
- Follow download progress and speed, cancel active transfers or retry failed and cancelled tasks.
  Downloads continue on the server when the panel closes. Reopen **Downloads** to see their status.
- Use **Disk** to check for Hugging Face updates, review changed files and rediscover installed models.
  Deleting files also removes the model's server settings and requires confirmation. Use **Models**
  to release memory while keeping the files. Resident, pinned, default and auxiliary models are protected.
- Browse **Catalog**, **Downloads** and **Disk** five entries at a time. Long names on **Disk** fit on
  one line. Deletion confirmations show the full name.
- Upgrading from 0.5.0 keeps storage schema 3, saved connections, provider catalogs and chat preferences.

## 0.5.0

### Minor Changes

- Install the same extension from npm as `openchamber-extension-omlx` or
  `@josegalre/openchamber-extension-omlx`. Both packages use the `omlx` extension ID.
- Open a model's settings in **Models** and choose **OpenCode** for local chat preferences or
  **oMLX server** for changes shared by all clients. Server settings require administrative access.
- Change the API alias, default model, pin, idle timeout and visibility. Use **Hidden** to find
  and restore eligible models. Local preferences stay attached to the original model ID.
- Set context and output limits, sampling parameters, tool result limits and supported reasoning
  options. Manage model profiles and shared templates, compare changes and protect customized copies.
- Configure DFlash or DFlash2 with a hidden draft model, quantization and verification settings.
  Review whether the change can unload or reload the model before confirming.
- On oMLX 0.8.8, preview a pasted recipe or restore model defaults. The extension blocks changes
  it cannot fully review and recover. **Previous settings** shows the old values until you close the dialog.
- The service checks server activity, queued requests and benchmarks before applying changes, then
  verifies the result. Upgrading from 0.4.0 keeps storage schema 3, connections, catalogs and preferences.

## 0.4.0

### Minor Changes

- Open **Usage** in the panel or full page to compare live generation speed, loaded models, memory and
  queued requests across servers. A warning appears at 90% of the model memory limit.
- Select a server in **Usage** to see hourly totals for **Today** or **Yesterday**, daily totals for
  **7 days** and a breakdown by model. History comes from oMLX. Current requests are read-only.
  Selecting a server here leaves the target in **Models** and **Server** unchanged.
- In **Work Status**, click a server name to collapse its card. Activity and speed stay visible.
  OpenChamber remembers each choice on devices that support local preferences. Click elsewhere on the
  card to open that server in **Models**. The header now has a single refresh button.
- The ZIP and npm package keep the extension icon and load README screenshots and diagrams from GitHub.
  Upgrading from 0.3.0 keeps storage schema 3, saved connections, chat preferences and catalogs.

## 0.3.0

### Minor Changes

- Open the gear next to a model in **Models** to choose whether it appears in OpenCode and set generation,
  reasoning and stop preferences. Closing the dialog keeps your draft while you stay in **Models**.
- Set a local context window and output budget per server and model. The dialog shows the native capacity
  and server limits separately. Local changes leave the oMLX server settings untouched.
- Send images to compatible vision models in chat. To enable tools, load a model, wait for the server to
  become idle, then confirm **Test tools** in **Capabilities and diagnostics**. The check sends up to two
  short requests to verify a streamed tool call and its result.
- Browse five models at a time. Switching between long and short tabs keeps the panel margins aligned.
- Upgrading preserves connections, credentials and catalogs. The service migrates local storage to schema 3.
  Refresh **Models** for each server to discover image support and updated token limits. Manual providers
  and the default OpenCode model stay unchanged.

## 0.2.0

### Minor Changes

- In **Settings**, save multiple oMLX servers and choose which one to manage. Upgrading preserves saved
  connections and keys. Open each existing server once to populate its local model catalog.
- **Models** lists generating models first, followed by other models in memory and those on disk. Confirm
  loads and unloads inline. The service finishes accepted operations even if you close the panel.
- **Server** shows connection details, memory use and diagnostics. **Work Status** shows all saved servers
  together, with a separate one-minute chart for each. Use **↻** to refresh the list or **↗** to open the panel.
- The bundled OpenCode V2 plugin adds **oMLX - Server name** to the chat picker and offers the reasoning
  levels each model supports. Text chat works with the panel closed. Existing manual providers and your
  default model stay unchanged.
- The ZIP, npm package and `stable` branch include the README screenshots and both animated architecture
  diagrams. Building the same files in different time zones now produces identical ZIPs.

## 0.1.0

### Minor Changes

- This first development release displays the extension version in the OpenChamber panel, full page
  and Work Status. The local service provides an authenticated health check.
- Server connections, model management and chat integration are not included in this release.

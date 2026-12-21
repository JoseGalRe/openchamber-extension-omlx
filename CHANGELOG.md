# openchamber-omlx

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

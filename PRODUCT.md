# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Developers who run models on one or more oMLX servers and use OpenChamber for coding sessions.
They need to know which server hosts a model, whether it is loaded and whether they can select it in chat.

## Product Purpose

Let developers choose a server, inspect model activity, load or unload models and use compatible models
in OpenChamber's chat picker. Keep the selected server visible when an action affects a running model.

## Operating Context

The panel and full page share a Solid 2 interface on desktop and mobile. Work Status provides a summary
while the developer stays in a session. The Node.js service runs on the OpenChamber host, which may be
on a different machine from both the browser and oMLX.

## Capabilities and Constraints

The local service manages multiple oMLX connections. Models, Library and Server target one server. Usage and Work Status
monitor all saved servers.

- **Models:** show activity alongside each model. Distinguish a loaded model from one configured for chat.
- **Library:** browse compatible repositories, follow server-owned transfers and manage files on disk.
  Keep deletion separate from releasing memory. Protect resident, pinned, default and auxiliary models.
- **Server:** show metrics for the selected server. Keep server totals available if per-model activity fails.
- **Usage:** compare live activity and inspect one server's calendar history and current requests. Keep this
  selection independent of the target for model operations.
- **Work Status:** summarize server and model activity without requiring the panel to be open. Remember which
  servers are collapsed on this device. Opening a card targets the corresponding server in Models.
- **Connections:** keep server settings in extension-owned SQLite storage. Keep saved keys out of the frames.
- **Model settings:** open the gear in Models to manage chat visibility, local context and generation settings
  for each model in the automatic OpenCode provider. Show server limits separately from local preferences.
  Enable tools after a confirmed streaming test. Preserve manually configured providers.

## Product Principles

- Identify the server and model before changing state.
- Distinguish missing measurements from zero activity.
- Report the extension's health separately from connectivity to an oMLX server.

## Evidence on Hand

`DESIGN.md` describes the interaction patterns. `README.md` covers setup and upgrades. The integration tests
use a loopback server to exercise these workflows without access to a real oMLX instance.

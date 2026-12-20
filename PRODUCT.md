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

`main` currently provides the version display and a local service health check. The following decisions
come from the `mvp` branch and guide future implementation:

- **Models:** show activity alongside each model. Distinguish a loaded model from one configured for chat.
- **Server:** show metrics for the selected server. Keep server totals available if per-model activity fails.
- **Work Status:** summarize server and model activity without requiring the panel to be open.
- **Connections:** keep server settings in extension-owned SQLite storage. Keep saved keys out of the frames.
- **Chat:** use OpenCode's provider integration for OpenAI-compatible models. Preserve manually configured providers.

## Product Principles

- Identify the server and model before changing state.
- Distinguish missing measurements from zero activity.
- Report the extension's health separately from connectivity to an oMLX server.

## Evidence on Hand

The `mvp` branch contains the working prototype, its setup instructions in `README.md` and the integration
notes in `PLAN.md`. Use those files to check behavior before carrying a feature into `main`.

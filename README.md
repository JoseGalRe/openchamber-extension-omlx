# oMLX for OpenChamber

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

Development scaffold for the oMLX extension. The panel and Work Status section show the extension version.
The local service exposes an authenticated `GET /health` endpoint on loopback.

This build has no model management, server storage or chat provider. It uses the same extension ID as the
MVP. Use an isolated OpenChamber profile for installation tests.

## Development

Use the Node.js and pnpm versions in `package.json`. Install with `pnpm install --frozen-lockfile`.

- `pnpm build` bundles the service and both Solid frames.
- `pnpm run zip` builds an installable archive in `dist/`.
- `pnpm ready` runs static analysis, spelling, packaging and tests with coverage.

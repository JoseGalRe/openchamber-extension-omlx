# openchamber-extension-omlx

This repository ships one OpenChamber extension: a local service, a Panel shared with the full page and mobile,
a separate Work Status frame and an OpenCode V2 provider plugin. Keep `omlx` as the extension ID.
Describe features and upgrades in terms of user-visible behavior, release versions and storage schemas.
Omit internal names for earlier builds from code, documentation and release notes.

## Read when

- Before changing a surface, read `PRODUCT.md` and `DESIGN.md` and inspect the adjacent controls and tests.
- Before changing connections, model operations, telemetry or chat, read `README.md`, the relevant schemas under
  `src/omlx/` and the simulated responses under `tests/fixtures/fake-omlx/`. Check field names, units, optional
  values and authorization against the target oMLX version. An advertised route alone proves none of these.
- Before changing distribution, inspect `package.json`, `vite.config.ts`, `scripts/package/`, `scripts/release/`
  and the workflows in `.github/workflows/`. Use the versions and commands declared by this checkout.

## Layout

- Give each domain its own folder and each module one owner. Use kebab-case for folders and filenames. Match the
  module stem throughout: `src/omlx/models/models.ts`, `models.types.ts`, `models.test.ts`. For a view use
  `src/frames/panel/tabs/models/models.tsx`, `models.types.ts`, `models.test.tsx`. Add files only when needed.
- Put **every named type** in its owning module's `<module>.types.ts`, including private aliases, props, internal
  state and test contracts. Import it with `import type`. Keep schema validation and executable code in the
  implementation. Reuse the owner's contract across consumers. Avoid inline object contracts and shared type dumps.
- Give each module an adjacent `<module>.test.ts` or `<module>.test.tsx`. Keep tab tests with their tab and
  cross-tab behavior in `panel.test.tsx`. Give a new responsibility its own named subfolder. Reserve
  `index.ts` and `index.tsx` for entrypoints. Keep `src/index.ts` as the service bootstrap, and keep frame HTML,
  styles, `src/frames/base.css` and frame configuration in their existing locations.
- `src/omlx/`: upstream HTTP, connection import, validation and normalization. Keep browser-safe contracts free of
  Node imports. `src/openchamber/`: authenticated routes, SQLite ownership, operation tracking and localization.
- `src/plugin/`: OpenCode's provider definition, read-only catalog and chat request hook. Keep its build independent
  of the service process. `src/frames/`: frame entrypoints, host bridge, activity monitor, tabs and shared UI.
  Give each reusable component a folder under `src/frames/components/`.
- Put reusable fixtures in `tests/fixtures/<name>/` and scripts in `scripts/<domain>/<name>/`. Follow the same
  naming and type rules there. Keep generated output in `dist/` and `coverage/`.

## Code and tests

- Use strict, erasable TypeScript, ESM, functions and closures. Give exports explicit types for `isolatedDeclarations`.
  Narrow `unknown` at boundaries. Use discriminated unions and predicates. Avoid `any`, enums and non-null assertions.
- Put value imports first, then type imports, local types before external ones. Keep `.ts` and `.tsx` extensions.
  Use `./` and `../` nearby. Beyond the parent use a domain alias from `tsconfig.node.json` or `tests/`.
  Use `#root/` for root files and longer imports in scripts run directly by Node. Preserve the project's
  `perfectionist/sort-imports` groups.
- Pass existing functions directly. Inline a one-use, one-expression callback. Name a callback when it has several
  statements, is reused or expresses a domain rule. Avoid functions that only forward arguments.
- Write English JSDoc above each type and property. Document parameters, results and an `@example` on callback
  properties. Give exported functions a purpose, `@param` entries and `@returns`. Use `//` inside functions to
  explain non-obvious constraints. Keep identifiers, code comments and repository documentation in English.
- Separate `const` and `let` groups with a blank line. Give destructuring, object and array literals and multiline
  declarations their own blocks. Separate side effects from a following `return` or `throw`. In tests group related
  assertions and leave a blank line before and after `flush()` and `dispose()` unless a block boundary is adjacent.
- Use English in tests, including UI assertions. Use Spanish only when testing localization.
  Use fictional server names and addresses in tests, documentation and screenshots.
- Test observable behavior with Vite+ and existing helpers. Use temporary profiles, private SQLite files and loopback
  servers. Restore mocks, timers and environment, close handles and remove only test-owned files. Stop test services
  by their own PID. Never run writes, inference or load tests against a real server without approval and an agreed model.

## Runtime boundaries

- Use Node APIs, including `node:sqlite`. Read the service port, token and data directory from OpenChamber at
  bootstrap. Bind to loopback and authenticate every request, including `/health`. Local readiness must work while
  oMLX is offline. Frames address stored server IDs and revisions through the host. Reject arbitrary remote paths.
- The service owns `omlx.sqlite` and migrations. Preserve IDs, revisions, credentials and catalog on upgrade.
  Test clean creation, legacy import, migration, reopen and rollback. Reject newer schemas. Coordinate every schema
  change with the plugin reader. Never write OpenCode's internal storage.
- Bind credentials to an exact normalized origin. Require explicit HTTP consent. Never follow redirects with a key.
  Keep keys out of frame responses, provider metadata, exports, logs and errors. Keep automatic provider IDs separate
  from manual providers. Preserve existing integrations and the user's default model.
- Allow one operation per server. Recheck eligibility before a write and verify residency afterward. Keep accepted
  jobs alive when a frame closes. Reconcile uncertain results with a fresh read; never replay a write automatically.
  Preserve aggregate activity when administrative details are unavailable.

## Frames

- Use Solid 2 and `@solidjs/web`. Connect to the host once in each frame entrypoint. Type the bridge and its fakes
  from the same minimal SDK contract. Build separate classic IIFEs for Panel and Work Status. Keep their selections
  independent. Wrap SDK controls in `src/frames/components/` and reuse them across surfaces.
- Read reactive values in JSX, memos, effect computations or handlers. Use `untrack` for intentional one-time reads.
  Subscribe in `onSettled` when the host may deliver a synchronous initial value. Key resetting effects on a memo.
  Guard writes before Solid flushes. Drop stale replies, suspend hidden polling and clean up timers and subscriptions.
- Get `t` from `useContext(Locale)` in components. Add matching English and Spanish keys. Translate at render time
  so pending and completed feedback follow locale changes. Keep user names and model IDs intact.
- Confirm load, unload and deletion inline with `ConfirmRow`. Name repeated actions with their target. Provide
  keyboard access, visible focus, text feedback and appropriate `status` or `alert` roles. Open external HTTPS links
  through the host. Test by role and label with `src/frames/testing/`. Check desktop and mobile in a real browser.

## Verification and delivery

- Run focused tests first. Run `pnpm ready` for implementation changes. Keep Oxlint, type checks, ESLint, spelling,
  ZIP validation and 100% per-file coverage of statements, functions, branches and lines. Fix failures at their source.
  Keep SonarQube coverage aligned with Vite+. No local SonarQube token is required.
- For packaging changes, compare the ZIP and npm file lists, check the guest manifest and bundled imports, and test
  clean install and replacement in an isolated profile. Check ZIP reproducibility across time zones.
- Inspect the final diff and report commands, failures and unverified behavior. Leave changes unstaged for review.
  Get explicit approval before dependency changes, commits, tags, pushes or publication. Sign commits and tags.

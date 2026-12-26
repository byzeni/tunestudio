# Tune Studio: Agent Guide

## Project Snapshot

- **Monorepo** (pnpm workspaces, tasks run by Vite+): a desktop UltraStar chart editor in the TunePerfect family
- **Stack**: TypeScript, Electron, Solid 2, ui-sdk (`@ui-sdk/solid`), Tailwind CSS v4, TanStack Router, Effect RPC
- **Toolchain**: Node 24, pnpm (shared versions in `pnpm-workspace.yaml`'s catalog, new releases wait a day) and Vite+
  (`vp`: Vite, Vitest, Oxlint, Oxfmt and the task runner; lint and format settings in the root `vite.config.ts`)
- Sub-packages have their own `AGENTS.md`; always check the nearest one first

## Setup

```bash
pnpm install
pnpm dev          # the studio app (Vite on :1430 + Electron)
pnpm build        # the app: renderer, main process, native addon
pnpm typecheck    # every tsconfig
pnpm test         # Vitest in every package (no build needed; once: `pnpm exec playwright install chromium` in apps/studio)
pnpm check        # lint, format, types, unused code and tests
pnpm test:e2e     # build, then the Playwright Electron end-to-end tests
```

## Universal Conventions

- **Solid 2, not Solid 1 or React**: `@solidjs/web` for DOM APIs and JSX types, `omit`/`merge` instead of
  `splitProps`/`mergeProps`, `onSettled` instead of `onMount`, two-argument `createEffect`, `class` objects/arrays
  instead of `classList`, lowercase attributes (`tabindex`), ARIA booleans as strings. Read
  `node_modules/solid-js/CHEATSHEET.md` when unsure
- **Formatting**: Oxfmt, 2-space indent, 120 line width, LF endings, sorted imports and Tailwind classes
- **Effect 4**: main-process services and domain logic run as Effects; **Effect Schema** validates RPC inputs and outputs,
  route search params and everything persisted (see `apps/studio/AGENTS.md`)
- **RPC**: Effect RPC (`effect/rpc`) between the renderer and Electron's main process, over a MessagePort
- **Routing**: TanStack Router (Solid) with file-based routes
- **Styling**: Tailwind CSS v4 with `class-variance-authority` for variants; colours only from theme tokens
- **UI primitives**: `@ui-sdk/solid` (unstyled parts on `@ui-sdk/core`'s behaviors, popups in the browser's top layer).
  Before using it follow the ui-sdk skill (`.claude/skills/ui-sdk`, pinned in `skills-lock.json`; update with
  `npx skills update ui-sdk`) and read `node_modules/@ui-sdk/solid/docs/llms.txt` and the pages of the components you
  touch; to build a new component, also search `node_modules/@ui-sdk/solid/docs/core.md` by heading and read
  `rendering.md` next to it. Where the skill and this guide disagree (it wants no JSDoc on app code), this guide wins
- **Icons**: `unplugin-icons` with `@iconify-json/lucide` (`import XIcon from "~icons/lucide/x"`)
- **Comments**: short JSDoc on exports; explain why, not what. No em dashes in prose (lint enforces it)
- **Tests**: Vitest for logic and components (`*.test.ts`, `*.test.tsx` beside the code), Playwright for end-to-end
  tests that drive the built Electron app (`apps/studio/e2e`)

## Testing

- Vitest projects are by extension: `unit` is `src/**/*.test.ts` (node), `ui` is `src/**/*.test.tsx` (jsdom),
  `browser` is `src/**/*.browser.test.tsx` (headless Chromium, for real layout or a real mouse), `electron`
  is `electron/**/*.test.ts` (node). `pnpm exec vp test run --project ui` (in `apps/studio`) runs one. Running a `.test.tsx`
  under `unit` prints "No test files found" and exits green. That is not a pass
- Smallest proof first: the one test file you touched (`pnpm exec vp test run src/lib/youtube.test.ts`), then the whole
  `pnpm test`, then `pnpm test:e2e` for anything the Electron shell touches
- Tests assert real behaviour against real components: query by role and accessible name, drive them with
  `@testing-library/user-event`. Don't mock the unit under test; mock only what can't run in the test runtime
  (`electron` in node tests)
- A test that only passes with a timeout or sleep is wrong: wait for the state you expect (`findBy*`, `expect.poll`)
- No snapshot-only tests

## Lint Rules Worth Knowing

- `shadcn/no-restyle`: call sites may only add layout classes to components from `~/components/ui`; add a variant
  in the component instead of restyling it
- `shadcn/no-raw-colors` / `no-unknown-classes`: use the theme tokens in `apps/studio/src/styles.css`
- `slop/*`: no em dashes, jargon, trivial wrappers or over-long comments
- `solid/*`: Solid reactivity and JSX rules (`eslint-plugin-solid` as an Oxlint JS plugin)
- `import/no-cycle`
- The rest is `@cloudflare/oxlint-config`, type-aware, with every warning an error. Rules turned off say why in
  `vite.config.ts`. Read what `vp lint --fix` changed: a fix can change behaviour

## JIT Index

| App           | Purpose                                 | Port | AGENTS.md                                      |
| ------------- | --------------------------------------- | ---- | ---------------------------------------------- |
| `apps/studio` | Electron desktop chart editor (Solid 2) | 1430 | [apps/studio/AGENTS.md](apps/studio/AGENTS.md) |

```bash
rg -n "createFileRoute" apps/*/src/routes      # find routes
rg -n "export function" apps/studio/src/components/ui   # find UI primitives
rg -n '^  "[a-z]+\.[a-zA-Z]+":' apps/studio/electron/rpc/handlers   # find RPC handlers
```

## Training (`training/`)

- A Python (uv) project, not a pnpm workspace: rebuilds, evaluates and exports the models the app downloads, and records
  the goldens and generates the tables and fixtures `apps/studio/electron/charting` tests against
  (`cd training && uv sync && uv run tst init --library <songs> && uv run tst status`,
  [training/README.md](training/README.md))
- Python with type hints, ruff-clean at 120 columns (`pnpm lint:training`, or `uv run ruff check` and
  `uv run ruff format` in `training/`: the dev group pins ruff, so don't use `uvx ruff`)
- Tests: `pnpm test:training` (the fast suite, offline, seconds), `uv run pytest -m slow` in `training/` with the
  real data. A change to what tst makes is checked with `tst fingerprint` before and after, and the exports with
  `tst export all --verify` (byte for byte against `training/shipped.sha256`)
- Never commit lyrics, audio, charts, weights, datasets, goldens or outputs: they live in the git-ignored
  `training/.local/` (or where `training/tst.toml` and the `TST_*` variables point). Split lists (song names, chart
  hashes) and `shipped.sha256` are fine

## CI and Releasing

- **CI** (`.github/workflows/ci.yaml`, on pull requests, and on main before releasing, Linux only): lint, format check, typecheck
  unused code (Knip) and Vitest's `unit`, `ui`, `browser` and `electron` projects. No e2e or packaging there: both need the release build of the
  native addon (Rust, whisper.cpp), which only the release build makes. `training.yaml` runs the training project's
  ruff and fast tests, only when `training/` or the app's generated charting tables change
- **Releasing**: Release Please (`release.yaml`, on every push to main, after CI) keeps a release pull request with the
  next version and the changelog, worked out from the commits since the last release (`feat` raises the minor version,
  `fix` the patch, and a breaking change the minor one until 1.0). Merging it sets `apps/studio/package.json`'s version (the one the app
  shows), tags it and makes a draft GitHub release. In the same run `build-app.yaml` packages macOS Apple Silicon (dmg,
  and the `.app.tar.gz` updates install), Windows x64 (installer) and Linux x64 (AppImage) on their own runners, then
  the upload job signs the update feed (`latest.json`, `latest.json.sig`, with the `TUNESTUDIO_UPDATE_KEY` secret,
  which only that job gets) and adds everything to the draft. Check the draft and publish it by hand: publishing is
  what offers it to every installed copy (the app reads the latest published release's feed). If a build fails, run
  Release by hand with `recover_tag` set to the draft's tag. Never edit the version, `CHANGELOG.md` or
  `.release-please-manifest.json` yourself
- **Dry run**: `gh workflow run build-app.yaml --ref <branch>` (or Actions → Build app → Run workflow) packages all
  three as the run's artifacts (kept 7 days), without a release
- Packaging checks what it made (`apps/studio/scripts/check-package.ts`): the addon and its GPU libraries, the
  archive's files, no source maps, and that the addon loads. Installers are unsigned (ad-hoc on macOS). The app
  updates itself from the published releases (`apps/studio/AGENTS.md`, Updates)

## Commits

- **Conventional Commits**: `type(scope): summary`, the summary lowercase and in the imperative, no period, e.g.
  `fix(editor): keep the selection when undoing a split` or `feat(import): read P3 duets`
- **Types**: `feat` (something users can do or see that's new), `fix` (a bug users hit), `perf`, `refactor`, `test`,
  `docs`, `build` (packaging, dependencies, the native build), `ci` (workflows), `chore` (everything else). The type
  decides the next version, and the release notes list only `feat`, `fix`, `perf` and `revert`, so pick it for what users
  notice
- **Scope** (optional): the area, e.g. `editor`, `import`, `export`, `usdb`, `native`, `transcribe`, `mac`, `windows`
- **Breaking changes**: `feat!:` plus a `BREAKING CHANGE:` footer saying what changed
- The body (optional) says why, wrapped at 72 characters

## Definition of Done

1. `pnpm lint`, `pnpm format:check` and `pnpm knip` pass with no warnings
2. `pnpm typecheck` passes
3. `pnpm test` passes; `pnpm build` and `pnpm test:e2e` pass for changes the app shell or a screen sees
4. Screens you changed look right in a screenshot (`pnpm shots` in `apps/studio`)

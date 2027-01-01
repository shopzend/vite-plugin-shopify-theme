# vite-plugin-shopify-theme

Connect a standard Shopify theme to Vite: one Theme Run CLI for development, production builds,
and pushes, plus one Vite plugin factory for HMR, production asset injection, and optional icon
snippet generation.

## Requirements

- Node.js 22.14 or newer;
- Vite 8;
- the Shopify CLI available on `PATH` for `dev`, `push`, `package`, and `doctor`;
- CLI commands run from the Vite project root so the project configuration can be resolved.

## Install

Install the package in every project so `vite.config.ts`, the CLI, and the generated Mixer Snippet
use the same version:

```bash
pnpm add -D vite-plugin-shopify-theme
```

An optional global installation makes `shopify-theme` available anywhere. The global command
delegates to the nearest project-local installation when one exists.

```bash
npm install -g vite-plugin-shopify-theme
```

## Vite configuration

```ts
import { join } from "node:path";
import { defineConfig, loadEnv } from "vite";
import shopifyTheme from "vite-plugin-shopify-theme";

const root = process.cwd();

export default defineConfig(({ mode }) => ({
  plugins: [
    shopifyTheme({
      entry: loadEnv(mode, root).VITE_LIVE_ENTRY,
      fullReload: false,
    }),
  ],
  resolve: {
    alias: {
      "~": join(root, "src"),
    },
  },
}));
```

The Theme Run CLI supplies the Theme Target privately. A direct `vite` invocation must instead
pass a `themePath`, relative to the current working directory or absolute, to `shopifyTheme()`.

The plugin owns configuration derived from the Theme Target:

- `#theme` points to the Theme Target root;
- the watcher skips other Theme Targets under the Vite root, keeping the current theme, the entry
  tree, and extra reload directories watched;
- build output and bundle naming target the theme's `assets/` directory.

The host owns the entry, root-source aliases, server transport settings, and CSS/JavaScript
framework plugins. The plugin does not parse project environment files or `shopify.theme.toml`.

## Icon snippets

Optional icon generation keeps each theme's icon selection with its Theme Target and converts
the selected icon libraries into Liquid snippets. The generated SVG ships with the theme, so
storefront rendering needs neither an icon JavaScript library nor an icon API request.

Use the configuration and manifest example in the [public options](src/types/index.ts).
The [generator](src/icons.ts) owns source loading, snippet parameters, file ownership, and output
reconciliation; the [icon plugin](src/plugins/icons.ts) connects generation to the development
and build lifecycles.

Commit the theme's selection and generated snippets together. Edit the selection and regenerate
instead of hand-editing generated files; keep hand-authored snippets outside the generator's
ownership. Install the selected icon libraries in the host toolchain so local development and
CI resolve the same sources from its lockfile.

## Theme Run CLI

```bash
shopify-theme dev     --path theme-frame --environment development
shopify-theme build   --path theme-frame
shopify-theme push    --path theme-frame --environment development --strict
shopify-theme package --path theme-frame
shopify-theme doctor  --path theme-frame
shopify-theme doctor  --path theme-frame --json
shopify-theme restore --path theme-frame
shopify-theme merge   --path theme-ci <demo-sha> <source-sha>
```

- `dev` starts Vite, runs `shopify theme dev`, forwards termination signals, and closes Vite after
  Shopify exits.
- `build` runs Vite in its standard `production` mode and verifies the current versioned production
  Mixer Snippet, the assets it references, an executable layout render tag (not inside `comment`
  or `raw`), and the absence of `/@vite/client` in the theme tree. It also checks every contextual
  JSON file (`templates/*.context.*.json`, `sections/*.context.*.json`): each `order` /
  `block_order` id and each override without `type` must exist in its `parent`. With `liveRef`,
  those ids must already exist in the parent at that ref, because Shopify's GitHub sync validates
  contextual JSON against the parent already on the store; release a new parent section or block
  before referencing it from a context file.
- `push` holds one run across build, production verification, and `shopify theme push`.
- `package` applies the same build and verification gate, packages only the standard theme
  directories without development entries, and fails before delivering the ZIP unless its entries
  match the packaged files byte for byte.
  The [packaging boundary](src/run/package.ts) uses a temporary directory containing only Shopify
  theme directories, excluding
  engineering instructions, tooling, source maps, and development metadata. The completed ZIP
  is moved back to the Theme Target and its final path is reported; the temporary directory is
  removed even when packaging fails.
- `doctor` reports plugin-owned state without acquiring or repairing the target lock, changing Git,
  or connecting to a store. `--json` returns stable diagnostic codes.
- `restore` restores the Mixer Snippet from the Git index and returns `skip-worktree` to its prior
  state so the clean theme can safely switch branches.
- `merge` merges full commit SHAs into the current branch in order, committing every merge except
  the last so the following `build` output joins its merge commit. Conflicts limited to plugin
  build outputs and the Mixer Snippet take the current branch's version (or its absence) and are
  listed; the rebuild replaces them. Any other conflict, or a Git failure before a conflict state,
  fails the command.

The CLI parses only the command and local `--path`. For `dev`, `push`, and `package`, every other
argument is passed unchanged to Shopify CLI; Shopify remains the source of truth for environments,
stores, remote Theme IDs, authentication, and option validation. `build` and `restore` accept no
Shopify options, `doctor` accepts only `--json`, and `merge` accepts only commit SHAs.

Version 0.1 intentionally removes the old local `--theme` / forced `--env` interface and the
`devHost` option. Migrate to `--path`, Shopify CLI's native `--environment`, and `devOrigin`; there
is no compatibility shim.

Every run resolves the real Theme Target path and acquires a process lock in the OS temporary
directory. Operations on the same target are mutually exclusive; different targets can run in
parallel. A stale lock is recovered when its recorded process no longer exists. Direct Vite runs
participate in the same lock and acquire it before changing Git index flags. Lock records are
published atomically; an unreadable record is never recovered automatically, and acquisition and
`doctor` report its path. Stale recovery is serialized; if its short recovery guard is itself
abandoned by a killed process, acquisition fails closed and reports the guard path to remove.

## Mixer Snippet and Git

`snippets/vite-mixer.liquid` has versioned generated forms:

- production form references Shopify `asset_url` assets;
- development form references the local Vite server and `/@vite/client`.

When wiring a new `layout/theme.liquid`, the plugin uses two render positions if it finds
`{{ content_for_header }}` on its own line. It preserves existing asset renders. Use the same
two positions in existing layouts and other templates that load Mixer after Shopify's header.
A cached privacy banner can start its request as soon as the browser parses
`content_for_header`. Keep the synchronous preview guard ahead of it and the assets at their
usual position, after any scripts that register components.

```liquid
{% render 'vite-mixer', mixer_phase: 'guard' %}
{{ content_for_header }}
{% render 'theme-scripts' %}
{% render 'vite-mixer', mixer_phase: 'assets' %}
```

The guard position emits no scripts in production or with `consentGuard: false`. A single
`{% render 'vite-mixer' %}` still emits both parts together. Regenerate the snippet with
the updated plugin before using the two positions. Older snippets ignore the parameter
and would load the assets twice.

For a Git-backed theme, development requires a tracked Mixer Snippet. By default its indexed
content must also contain the current production form. The first-time workflow is therefore:

```bash
shopify-theme build --path theme-frame
git -C theme-frame add snippets/vite-mixer.liquid layout/theme.liquid assets/
git -C theme-frame commit -m "Initialize Vite assets"
shopify-theme dev --path theme-frame --environment development
```

At dev startup the plugin validates the indexed production form by default, sets `skip-worktree`, then writes
the development form to the working tree. `git add -A` can therefore stage and commit all other
theme code while dev is running. The flag and development form intentionally survive abnormal
termination; the next dev overwrites them. Build clears the flag and leaves a visible production
form. A non-Git Theme Target runs without index management.

By default, missing, mismatched, or unknown Mixer Snippet markers block dev. For an old or unknown
marker, run `shopify-theme build --path <theme>` and stage the generated snippet once.
Set `gitMixer: "track"` to skip only this indexed format check during dev, for example when
using a legacy Mixer. The snippet must still be tracked and `skip-worktree` management stays enabled.
Production validation, `doctor`, and `restore` keep their existing checks.

## Phone and LAN debugging

Set Vite's `server.host` to `0.0.0.0` (or a specific LAN interface) and use
`devOrigin: "network"`. Then pass Shopify CLI's native host option through the Theme Run CLI. The
phone and development machine must share a LAN, and the firewall must allow both listeners.

```ts
shopifyTheme({ entry: "src/main.ts", devOrigin: "network" });
```

```bash
shopify-theme dev --path theme-frame --environment development --host 0.0.0.0
```

Open the LAN preview URL printed by Shopify CLI on the phone. Avoid a remote HTTPS preview that
loads a LAN HTTP Vite origin: browsers will normally reject that as mixed content. An explicit
HTTPS proxy or tunnel origin can instead be configured as a complete `devOrigin` URL.

## Options

| Option         | Type                                  | Default               | Purpose                                                                                                                                                                                                                                                                                         |
| -------------- | ------------------------------------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `entry`        | `string`                              | — (required)          | Entry file inside the Vite root, as a root-relative or absolute path. Dev injects its script tag; build bundles from it.                                                                                                                                                                        |
| `themePath`    | `string`                              | —                     | Theme root relative to the current working directory or absolute. Required for direct Vite runs; the Theme Run CLI supplies it privately.                                                                                                                                                       |
| `mixerSnippet` | `string`                              | `"vite-mixer.liquid"` | Generated Mixer Snippet file name.                                                                                                                                                                                                                                                              |
| `branchPrefix` | `string[] \| false`                   | `["dev"]`             | Git branch-prefix allowlist checked before dev starts; any match passes. Non-Git Theme Targets skip it; `false` disables the check.                                                                                                                                                             |
| `gitMixer`     | `"verify" \| "track" \| false`        | `"verify"`            | `"verify"` requires the indexed Mixer production form at dev startup and manages the tracked Mixer with `skip-worktree`; `"track"` skips only the form check; `false` performs no Git operations.                                                                                               |
| `fullReload`   | `string[] \| false`                   | `[]`                  | Extra root-relative directories that trigger full reload. Vite module-graph files remain on HMR; `false` disables the reload plugin.                                                                                                                                                            |
| `devOrigin`    | `"local" \| "network" \| http(s) URL` | `"local"`             | Chooses the Vite origin written to the dev Mixer: resolved local URL, resolved network URL, or an explicit proxy/tunnel origin. Vite still owns transport and listen.                                                                                                                           |
| `parallelWarn` | `number \| false`                     | `0`                   | Warns when pre-existing Shopify dev processes exceed the threshold. `false` disables the check.                                                                                                                                                                                                 |
| `consentGuard` | `boolean`                             | `true`                | Dev only. Blocks same-origin requests from Shopify's privacy banner, which otherwise make `shopify theme dev` lose its storefront password session and redirect every page to `/password`. The banner does not appear in the dev preview; set `false` to test it on a store without a password. |
| `liveRef`      | `string`                              | —                     | Git ref of the theme version currently on the store, such as `"origin/main"`. The production gate then requires contextual JSON references to exist in that version's parent. Unset checks local consistency only.                                                                              |
| `debug`        | `boolean`                             | `false`               | Enables debug logging. Read from this option only.                                                                                                                                                                                                                                              |

Optional fields are normalized with `??`: an explicit `undefined` falls back to the default, while
legitimate opt-out values such as `false` are kept as-is. UI libraries are deliberately outside
the package.

## Code splitting

Splitting is opt-in by how the host authors code, with no plugin option involved. A dynamic
`import()` produces an async chunk; a rolldown `codeSplitting` group produces an initial chunk:

```ts
// vite.config.ts — optional vendor split
export default defineConfig({
  plugins: [shopifyTheme({ entry: "src/main.ts" })],
  build: {
    rolldownOptions: {
      output: { codeSplitting: { groups: [{ name: "vendor", test: /node_modules/ }] } },
    },
  },
});
```

Without splitting the build keeps the flat single-file shape. With splitting:

- Entries keep stable names (`vite-mixer.js`, `vite-mixer.css`); the snippet references them via
  `asset_url`, whose version parameter handles cache busting.
- Chunks and async CSS are content-addressed (`vite-mixer.[name].[hash].js|css`) and loaded
  relative to the importing module — Shopify serves `assets/` flat on its CDN, and the hash makes
  stale caches impossible. The build runs with a relative `base` for this reason.
- Initial chunks (static imports of an entry, collected recursively) get
  `<link rel="modulepreload">` tags in the snippet, and their CSS gets stylesheet tags;
  dynamically imported chunks and their CSS are loaded on demand and stay out of the snippet.
- Names matching `vite-mixer.*.js|css` (with a middle segment) are a reserved namespace: after
  each build the plugin deletes files in that namespace that the build did not produce. Do not
  hand-author assets under such names. Committed chunk files change across builds; commit the
  deletions together with the new outputs.

## Theme CI

For themes with a development branch and separate demo and installation outputs, call
[theme-publish.yml](.github/workflows/theme-publish.yml). A push to `main` builds `demo`.
Manually merge editor changes from `demo` into `main` before publishing either output.
Dispatch on `main` with the reviewed `release-sha` to build `release` separately.
For themes that only need a demo, set `demo-only: true` and omit the manual trigger.
The toolkit supplies the JSON checks and installation settings conversion invoked by
[the publishing script](scripts/publish-theme.sh).

Themes with a separate candidate review call the shared [build](.github/workflows/theme-build.yml),
[promote](.github/workflows/theme-promote.yml), and [package](.github/workflows/theme-package.yml)
workflows. The caller's workflow reference selects the plugin revision. Each caller supplies its
toolkit repository through the workflow inputs; the [toolchain action](.github/actions/toolchain/action.yml)
checks out that workspace and uses its own dependency lockfile. Themes do not maintain separate
toolchain configuration files or lockfile copies.

Each toolkit must maintain a lockfile matching its own dependency declarations and the selected
plugin's [dependency declarations](package.json). Verify a frozen install after either changes.
Node selection is delegated to Vite+, and Shopify CLI is installed from the latest release.
The package workflow records the actual toolkit commit, Node and CLI versions, and lockfile digest
in the release manifest.

## Development

Development uses Vite+; its Node requirements are declared in the installed toolchain.
The plugin's consumer requirements remain in [package.json](package.json).
Development follows [Vite+'s dependency alignment](https://viteplus.dev/guide/local-cli#manual-installation)
so direct Vite imports and the toolchain share one core implementation. Keep the
[development dependencies](package.json) and [package-manager overrides](pnpm-workspace.yaml)
aligned, and refresh both this package's lockfile and the host toolkit's lockfile when
changing development dependencies. The plugin keeps its public Vite peer requirement;
consumers do not need Vite+.

```bash
vp check
vp run typecheck
vp run test
vp run build
vp run test:package
```

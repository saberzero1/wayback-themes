# Wayback Themes

Obsidian community plugin. A theme browser that can install any archived
version of any community theme, including delisted themes and themes whose
repository is gone. Data comes from
[obsidian-theme-archive](https://github.com/saberzero1/obsidian-theme-archive)
(cloned locally at `~/Repos/obsidian-theme-archive`).

## Commands

- Package manager: **npm**. Bundler: **esbuild** (`esbuild.config.mjs`).
- `npm run build`: typecheck + production build to `main.js`.
- `npm run dev`: watch; each build is copied into `test-vault/.obsidian/plugins/wayback-themes/`.
- `npm run typecheck`: `src/` and `test/` (test/tsconfig.json).
- `npm run lint`: ESLint with `eslint-plugin-obsidianmd` + Stylelint (`stylelint-config-obsidianmd`).
- `npm run format` / `format:check`: Prettier (tabs, single quotes).
- `npm test`: Vitest unit tests. `npm run test:coverage` enforces thresholds.
- `npm run test:e2e`: dev build + WebdriverIO in a real Obsidian (`wdio-obsidian-service`).
- `npm run test:e2e:mobile`: the same suite plus layout specs in the emulated phone UI.
- `npm run test:e2e:android`: the same on the real Obsidian Android app (Appium +
  Android emulator, `wdio.android.conf.mts`). Run inside `nix develop .#android`
  after `android-avd-setup` once. Not in CI (needs KVM and a multi-GB SDK); run
  it before releases and after changes to file access, networking or layout.
  Known limitation: the emulator itself (not Obsidian) can segfault after a
  few minutes of continuous load on some hosts; it shows up as "not connected
  to DevTools" right after `Logcat terminated with code 255`. Use the SwANGLE
  renderer set in the config (SwiftShader Vulkan crashes much sooner) and
  rerun long specs (`--spec`) individually if that happens.
- `npm run verify`: typecheck, lint, format check, coverage. Run before committing.
- NixOS: `nix develop` (or direnv) for Node and Electron libraries.
  `e2e-headless [cmd]` runs the e2e suite (or `cmd`) on a private Xvfb display.

## Architecture

```
src/
  main.ts                 Lifecycle only: wire dependencies, settings tab, commands, ribbon.
  settings.ts             Settings + persisted data (`PluginData`), `normalizeData()` validation.
  controller.ts           ThemeController: the only API the UI uses.
  commands/index.ts       Command registration (stable IDs, see below).
  archive/
    types.ts              ArchiveIndex / ArchiveTheme / ArchiveVersion.
    parse.ts              Validates index.json (schema 1); skips malformed entries.
    client.ts             ArchiveClient: URLs, downloads, sha256 verification. HTTP is injected.
    cache.ts              IndexRepository: memory + disk cache, max age, offline fallback.
    filter.ts             Search / filter / sort (pure).
  themes/
    version.ts            Version comparison, minAppVersion support checks (pure).
    installer.ts          Folder naming, manifest building, writing files, installed-state detection.
    theme-host.ts         The ONLY place that touches Obsidian's internal `app.customCss`.
  ui/                     Modal (list + detail views), cards, settings tab, confirm dialog.
  utils/hash.ts           SHA-256 via Web Crypto.
```

### Data source contract

- The plugin reads `index.json` from the archive root via
  `https://raw.githubusercontent.com/saberzero1/obsidian-theme-archive/master/`
  (primary, always current). The archive is ~10 GB / 44k files, far too large
  for the GitHub tree API or a jsDelivr directory listing, so `index.json` is
  the single entry point.
- jsDelivr (`cdn.jsdelivr.net/gh/saberzero1/obsidian-theme-archive@master/`)
  serves individual files from the same repo: screenshots always come from it
  (7-day browser cache, keeps the gallery off GitHub's rate limits), and
  `ArchiveClient` retries the index or a whole version there when GitHub
  fails. A version is always downloaded from one host, never mixed.
- Optional fields stay backward compatible within schema 1, e.g. `names`
  (every name a renamed theme had, oldest first), parsed into `formerNames`,
  and `previews` (`{desktop, mobile}` lists of the community directory's WebP
  previews, paths relative to `themes/<id>/`; paths leaving that folder are
  dropped).
- Images: `ArchiveClient.previewImages(theme, form)` picks the mobile set on
  phones (`Platform.isPhone`), else the desktop set, else `screenshot`; each
  image tries jsDelivr, then GitHub (new files reach jsDelivr late), and the
  cover falls back to the screenshot. Cards always use the desktop cover; the
  theme page shows the whole set (`src/ui/screenshot.ts`). File names are the
  directory's image ids, so a URL's content never changes.
- `latest` (per theme): the version Obsidian's own browser installs, kept
  only when it names an archived version. `currentVersion()` uses it when
  offered, else the highest offered version; versions are ordered by number,
  so the highest isn't always the current one. Marked "Current" in the
  version table. Per-version `repo` is parsed too.
- Status `unlisted` (optional `unlisted: {submitted, why}`, parsed into
  `neverListed`): submitted to the community directory but never installable
  there, so no `first_listed`/`last_listed`. Shown as "Never listed" with the
  reason; the status filter calls it `never`, and delisted plus removed
  `former`.
- `index.json` is generated by `write_api_index()` in the archive's
  `scripts/archive.py` (`archive.py index`). **The schema is shared**: change
  `src/archive/parse.ts` and the archive script together, and bump `schema` on
  breaking changes (`SUPPORTED_SCHEMA`).
- Files are fetched from `themes/<id>/<version>/`: `archive.json` (sha256 of
  each file), the stylesheet (`theme.css`, or `obsidian.css` for pre-0.16
  themes) and `manifest.json` when the version had one.

### Installing

- Install folder: `<configDir>/themes/<community-list name>` (sanitized), the
  same folder Obsidian's own browser uses. Never invent a different folder.
  Exception: an existing install under a former name (`candidateFolders()`)
  is replaced in place rather than duplicated. `installTarget()` decides.
- Two archived themes can share a name (e.g. `atomus` and `atomus-ph17`). A
  folder recorded as belonging to another theme is not "installed" for this
  one, and installing over it always asks (`replacedThemeId()`).
- One install per folder at a time (`ThemeController` keeps a busy set; the
  UI also locks every install button while one runs).
- The stylesheet is written byte-for-byte as `theme.css`, after the checksum
  check. Nothing is written if any download fails.
- `manifest.json` is the archived one with `name` = folder, `version` = the
  archive version (`0.0.0` for `legacy-*`/snapshot versions), and a
  `minAppVersion` above the running Obsidian lowered to it (only reachable via
  the opt-in **Show unsupported versions** setting).
- `PluginData.installed` records what the plugin installed per folder. A record
  only counts while the installed manifest's version still matches it (the
  user may have updated through Obsidian since).
- The archive occasionally merges a theme into another (a renamed or
  transferred repository), and the old id disappears from `index.json`.
  `resolveRecords()` moves a record with an unknown id to the one theme that
  installs into its folder (the old name is among the survivor's `names`), or
  ignores it when that's ambiguous. Stored records are never rewritten; the
  next install into the folder replaces the record.

### Obsidian internals

`app.customCss` (themes, active theme, `setTheme`, `readThemes`) and
`app.setting` are undocumented. Keep all `customCss` access in
`theme-host.ts`, behind optional chaining, so a changed internal API degrades
instead of crashing.

## Testing

- **Unit** (`test/unit/`, Vitest, Node environment): everything outside
  `src/ui`, `src/commands` and `main.ts`. `obsidian` is aliased to
  `test/unit/__mocks__/obsidian.ts`; add to it only what tested code imports.
  Fakes for the adapter, theme host and cache store are in `test/helpers/fakes.ts`.
  Coverage thresholds in `vitest.config.ts` are a ratchet: raise them when
  coverage improves, never lower them to make a change pass.
- **E2E** (`test/specs/*.e2e.ts`, WebdriverIO + `wdio-obsidian-service`):
  UI and lifecycle in a real Obsidian. Specs call `stubArchive()` (in
  `test/specs/helpers.ts`) to serve the fixture archive instead of the network.
  `stubArchive()` also exposes failure injection (`setStubFailures`) and request
  inspection (`takeStubRequests`); `resetThemes()` gives each test a clean
  themes folder. `edge-cases.e2e.ts` covers installs over Obsidian-installed
  themes, former names, locking, missing files, mirror fallback, rate limits
  and the disk cache. `previews.e2e.ts` serves the fixture images over a
  local HTTP server (images load through `<img>`, not the client) and is
  skipped on Android.
  CI runs them against the oldest supported Obsidian (`minAppVersion`) and the
  latest, and again in the mobile UI (`wdio.mobile.conf.mts`, `emulateMobile`
  at 390×844) together with `test/specs/mobile/` layout checks (no sideways
  overflow, one column, stacked theme page). `SCREENSHOT_DIR=<dir>` saves
  screenshots of key screens for reviewing layouts by eye.
- Settings tab: `getSettingDefinitions()` for 1.13+ (searchable) and
  `display()` as the pre-1.13 fallback, both built from shared definitions.
  Never call `display()` yourself.
- **Fixtures** (`test/fixtures/archive/`): a miniature archive in the real
  layout with real sha256 hashes. Files must stay byte-for-byte (excluded from
  Prettier, `-text` in `.gitattributes`). If you change a fixture file, update
  its hash in the version's `archive.json`.

Themes in the fixture archive: `aurora` (formerly "Northern Lights"; legacy +
1.0.0 + 2.0.0 + 3.0.0 that needs Obsidian 99; `latest` is 1.0.0, below the
higher-numbered 2.0.0; two desktop previews and one mobile preview), `old-paper` (removed, repo gone,
legacy only), `future-glass` (only an unsupported version, hidden by default;
lists "Old Paper" as a former name, which must be ignored because another theme
uses it), `rose-pine` (accented name, manifest with a BOM), `sketchbook`
(status `unlisted`: submitted but never listed, with an `unlisted` reason and
no listing dates).

## Conventions

- TypeScript strict, `noUncheckedIndexedAccess`. No runtime dependencies.
- `minAppVersion` is 1.5.3 (the first public 1.5 release). Don't use newer
  APIs without bumping it (and the e2e matrix), unless they're optional
  overrides that older versions simply ignore (like `getSettingDefinitions()`).
  `npm run lint` must report zero problems.
- Network only through the injected `HttpGet` (Obsidian's `requestUrl` in
  production, which works on mobile and avoids CORS). Never `fetch`.
- File access only through `app.vault.adapter`, under `configDir/themes` and
  the plugin folder. No Node/Electron APIs: the plugin supports mobile.
- Register listeners with `this.register*`; UI code must clean up observers in
  `onClose`.
- UI copy: sentence case, short, "select" rather than "click". Plugin and brand
  names allowed by the ESLint `sentence-case` config.
- Stable command IDs, never rename: `open-theme-browser`, `refresh-archive-index`.
- CSS: everything prefixed `wbt-`, Obsidian CSS variables only, no inline styles.

## Releasing

`npm version <patch|minor|major>` updates `manifest.json` and `versions.json`
(tag without a `v` prefix, see `.npmrc`). Pushing the tag runs
`.github/workflows/release.yml`, which uses `obsidianmd/obsidian-workflows`
(`mode: release`): community-directory validation and scanner lint (always
strict in release mode), build, attestation, and a draft release with
`main.js`, `manifest.json` and `styles.css`. The same action runs in PR mode
in `lint.yml` (`obsidian-checks` job), so scanner findings surface before a
release. Publish the draft manually.

## Policies

Follow Obsidian's [developer policies](https://docs.obsidian.md/Developer+policies)
and [plugin guidelines](https://docs.obsidian.md/Plugins/Releasing/Plugin+guidelines).
Any new network request must be essential and disclosed in README.md. No
telemetry, no remote code: only CSS and JSON are downloaded.

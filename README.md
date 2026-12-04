# Wayback Themes

A theme browser for [Obsidian](https://obsidian.md), like the built-in one, but
with every version of every community theme that was ever listed. Use it to:

- **Go back to an older version** of a theme after an update you don't like.
- **Install themes that are no longer listed**, including themes whose
  repositories have been deleted, and themes that were submitted to Obsidian
  but never listed (labelled **Never listed**, with the reason).
- **Install versions that claim to need a newer Obsidian** (optional, off by
  default). Theme `minAppVersion` requirements are often stricter than needed.

Themes come from the
[Obsidian theme archive](https://github.com/saberzero1/obsidian-theme-archive),
which keeps a byte-for-byte copy of every released version of every community
theme, updated daily.

## Usage

Open the browser from the ribbon (history icon), the command palette
(**Wayback Themes: Open theme browser**), or **Settings → Wayback Themes →
Open**.

- Search by theme name, author or repository, and filter by status (listed /
  no longer listed / never listed), dark or light mode, and whether the theme is installed.
- Select a theme to see its details and every archived version, highest
  version number first, with the date, the Obsidian version it requires, and
  where the archive found it. **Current** marks the version Obsidian's own
  theme browser installs (or installed, when the repository is gone).
- Select **Install** next to a version, then **Use** to switch to it.

A theme is installed into `<vault>/.obsidian/themes/<theme name>/`, the same
folder Obsidian's own theme browser uses, so it replaces (and can be replaced
by) the official install. If you installed a theme before it was renamed, the
plugin finds it under its old name and replaces it there instead of adding a
second copy. Versions from before themes had a `manifest.json` are installed
with version `0.0.0`.

Installing over an existing theme asks first (unless you turn that off), and
always asks when it would replace a *different* theme that happens to have the
same name, or when the version needs a newer Obsidian. Nothing is written
unless every file downloaded and passed its checksum.

> [!NOTE]
> Obsidian checks installed themes for updates. If you install an older
> version of a theme that is still listed, Obsidian will offer to update it
> under **Settings → Appearance → Themes**. Don't accept the update if you
> want to keep the older version.

## Settings

| Setting | Default | |
| --- | --- | --- |
| Show unsupported versions | Off | Also offer versions whose manifest requires a newer Obsidian. When installed, their `minAppVersion` is lowered to your Obsidian version. They may not display correctly. |
| Show screenshots | On | Load theme preview images. Turn off to save data. |
| Confirm before replacing | On | Ask before replacing an installed theme with another version. |
| Refresh interval | 24 hours | How long the downloaded list of themes is reused before it's downloaded again. |

## Network use and privacy

This plugin needs network access, because the themes it installs aren't part
of the plugin. Requests are only made when you open the browser, refresh the
list or install a theme, and only to two hosts serving the same public
archive: GitHub (`raw.githubusercontent.com`) and the jsDelivr CDN
(`cdn.jsdelivr.net`), which mirrors it.

- The archive index (`index.json`, about 250 KB compressed), from GitHub,
  cached in the plugin's folder for the refresh interval.
- Theme preview images, while browsing (can be turned off): the small WebP
  previews authors upload to the community directory, or the theme's
  screenshot when it has none. Phones show a theme's mobile previews when it
  has them. These come from jsDelivr, which the browser caches for a week, so
  scrolling through the gallery doesn't run into GitHub's rate limits; an
  image jsDelivr doesn't have yet is loaded from GitHub. Images load only as
  they scroll into view.
- The files of the version you install, from GitHub. Each download is checked
  against the sha256 checksum recorded in the archive before anything is
  written.

If GitHub is unreachable or rate-limits a request, the plugin retries it on
jsDelivr (which can be up to 12 hours behind).

No data about you or your vault is sent, and there is no telemetry. The
plugin only writes to `.obsidian/themes/` and its own plugin folder.

Themes belong to their authors and are distributed under their own licenses.
See each theme's repository, linked in the browser.

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md) for the full contributor guide.

Requires Node.js 22.12 or later. On NixOS (or with Nix), `nix develop` (or
direnv) provides Node and the libraries Obsidian needs for end-to-end tests.

```sh
npm install
npm run dev          # build on change and copy into test-vault/
npm run build        # production build
npm run lint         # ESLint (eslint-plugin-obsidianmd) + Stylelint
npm run typecheck    # source and tests
npm test             # unit tests (Vitest)
npm run test:coverage
npm run test:e2e     # end-to-end tests in a real Obsidian (WebdriverIO)
npm run test:e2e:mobile  # the same, plus layout checks, in the mobile UI at phone size
npm run test:e2e:android # the same on the real Obsidian Android app (see below)
npm run verify       # everything except e2e
```

End-to-end tests download Obsidian into `.obsidian-cache/` and open it with
`test-vault/`. To run them without windows popping up, use
`e2e-headless` from the Nix shell (a private Xvfb display). Set
`OBSIDIAN_VERSION` to test a specific Obsidian version. They never contact the
real archive: the specs serve `test/fixtures/archive/` instead.

### Android

`test:e2e:mobile` emulates the mobile UI inside the desktop app.
`test:e2e:android` runs the suite on the real Obsidian Android app in an
Android emulator (needs KVM, and several GB for the SDK and system image):

```sh
nix develop .#android     # Android SDK, emulator, JDK
android-avd-setup         # once: creates the obsidian_test emulator
npm run test:e2e:android  # boots it headless, installs Obsidian, runs the specs
```

Without Nix, install Android Studio, create an AVD named `obsidian_test`, and
set `ANDROID_HOME`.

### Releasing

```sh
npm version patch   # bumps package.json, manifest.json and versions.json
git push --follow-tags
```

The release workflow uses Obsidian's official
[obsidian-workflows](https://github.com/obsidianmd/obsidian-workflows) action:
it validates the plugin against the community directory's checks, builds it,
attests the build and drafts a GitHub release with `main.js`, `manifest.json`
and `styles.css`. Review and publish the draft on the Releases page.

## License

[MIT](LICENSE)

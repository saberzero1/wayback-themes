import { normalizePath } from 'obsidian';
import type { ArchiveClient } from '../archive/client';
import type { ArchiveTheme, ArchiveVersion } from '../archive/types';
import type { ThemeHost } from './theme-host';
import { compareVersions, isReleaseVersion } from './version';

/** The filesystem operations the installer needs (a subset of `DataAdapter`). */
export interface InstallAdapter {
	exists(path: string): Promise<boolean>;
	mkdir(path: string): Promise<void>;
	write(path: string, data: string): Promise<void>;
	writeBinary(path: string, data: ArrayBuffer): Promise<void>;
}

/** What the plugin remembers about a theme it installed. */
export interface InstallRecord {
	themeId: string;
	/** The archive version directory that was installed. */
	version: string;
	/** The `version` written to the installed manifest. */
	manifestVersion: string;
	/** ISO timestamp. */
	installedAt: string;
}

/**
 * The folder a theme is installed into, under `<configDir>/themes`. Obsidian's
 * own theme browser uses the theme's community-list name, so installing here
 * replaces (and is replaced by) the official install.
 */
export function themeFolderName(theme: ArchiveTheme): string {
	const cleaned = theme.name
		// eslint-disable-next-line no-control-regex -- strip control characters
		.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '')
		.replace(/[. ]+$/, '')
		.trim();
	return cleaned || theme.id;
}

/** Placeholder version for snapshots that predate versioned releases. */
export const SNAPSHOT_MANIFEST_VERSION = '0.0.0';

/**
 * The manifest to install. Starts from the archived manifest (if any), then:
 * - `name` is the install folder's name, which Obsidian expects;
 * - `version` is the archived version, or `0.0.0` for unversioned snapshots,
 *   so Obsidian treats them as older than any release;
 * - a `minAppVersion` newer than this Obsidian is lowered to this Obsidian's
 *   version. Installing such a version is an explicit opt-in.
 */
export function buildManifest(
	theme: ArchiveTheme,
	version: ArchiveVersion,
	archived: Record<string, unknown> | null,
	folder: string,
	appVersion: string,
): Record<string, unknown> {
	const manifest: Record<string, unknown> = { ...(archived ?? {}) };
	manifest.name = folder;
	manifest.version = isReleaseVersion(version.version)
		? version.version
		: SNAPSHOT_MANIFEST_VERSION;
	const minAppVersion =
		typeof manifest.minAppVersion === 'string'
			? manifest.minAppVersion
			: '0.16.0';
	manifest.minAppVersion =
		compareVersions(minAppVersion, appVersion) > 0
			? appVersion
			: minAppVersion;
	if (typeof manifest.author !== 'string') manifest.author = theme.author;
	if (typeof manifest.authorUrl !== 'string' && !theme.repoGone) {
		manifest.authorUrl = `https://github.com/${theme.repo}`;
	}
	return manifest;
}

/** Downloads archived versions and writes them into the vault's themes folder. */
export class ThemeInstaller {
	constructor(
		private readonly adapter: InstallAdapter,
		private readonly host: ThemeHost,
		private readonly client: ArchiveClient,
		private readonly appVersion: string,
		private readonly now: () => Date = () => new Date(),
	) {}

	async install(
		theme: ArchiveTheme,
		version: ArchiveVersion,
	): Promise<{ folder: string; record: InstallRecord }> {
		// Download (and verify) everything before touching the vault.
		const files = await this.client.fetchVersion(theme, version);
		const folder = themeFolderName(theme);
		const root = normalizePath(this.host.themesFolder());
		const dir = normalizePath(`${root}/${folder}`);
		if (!(await this.adapter.exists(root))) await this.adapter.mkdir(root);
		if (!(await this.adapter.exists(dir))) await this.adapter.mkdir(dir);

		const manifest = buildManifest(
			theme,
			version,
			files.manifest,
			folder,
			this.appVersion,
		);
		await this.adapter.writeBinary(`${dir}/theme.css`, files.css);
		await this.adapter.write(
			`${dir}/manifest.json`,
			JSON.stringify(manifest, null, '\t'),
		);
		await this.host.refresh();
		return {
			folder,
			record: {
				themeId: theme.id,
				version: version.version,
				manifestVersion: String(manifest.version),
				installedAt: this.now().toISOString(),
			},
		};
	}
}

/** What's installed for a theme, as far as the plugin can tell. */
export interface InstalledState {
	folder: string;
	/** The archive version, when it can be identified. */
	version?: string;
	/** The installed manifest's version. */
	manifestVersion?: string;
	active: boolean;
}

export function installedState(
	theme: ArchiveTheme,
	host: ThemeHost,
	records: Readonly<Record<string, InstallRecord>>,
): InstalledState | null {
	const folder = themeFolderName(theme);
	const manifest = host.installedThemes()[folder];
	if (!manifest) return null;
	const state: InstalledState = {
		folder,
		active: host.activeTheme() === folder,
	};
	if (manifest.version) state.manifestVersion = manifest.version;
	const record = records[folder];
	if (
		record &&
		record.themeId === theme.id &&
		record.manifestVersion === manifest.version
	) {
		// Installed by this plugin and not updated since.
		state.version = record.version;
	} else if (
		manifest.version &&
		theme.versions.some((v) => v.version === manifest.version)
	) {
		// Installed elsewhere (e.g. Obsidian's theme browser).
		state.version = manifest.version;
	}
	return state;
}

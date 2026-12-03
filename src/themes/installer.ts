import { normalizePath } from 'obsidian';
import type { ArchiveClient } from '../archive/client';
import type { ArchiveTheme, ArchiveVersion } from '../archive/types';
import type { InstalledManifest, ThemeHost } from './theme-host';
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

export type InstallRecords = Readonly<Record<string, InstallRecord>>;

/** Turns a theme name into a folder name that is valid on every platform. */
export function sanitizeFolderName(name: string): string {
	return (
		name
			// eslint-disable-next-line no-control-regex -- strip control characters
			.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '')
			.replace(/[. ]+$/, '')
			.trim()
	);
}

/**
 * The folder a theme is installed into, under `<configDir>/themes`. Obsidian's
 * own theme browser uses the theme's community-list name, so installing here
 * replaces (and is replaced by) the official install.
 */
export function themeFolderName(theme: ArchiveTheme): string {
	return sanitizeFolderName(theme.name) || theme.id;
}

/**
 * Folders the theme may already be installed in: its current name first,
 * then the names it had before (Obsidian keeps the folder name from when the
 * theme was installed, even after the theme is renamed).
 */
export function candidateFolders(theme: ArchiveTheme): string[] {
	const folders = [
		themeFolderName(theme),
		...theme.formerNames.map(sanitizeFolderName),
	];
	return [...new Set(folders.filter(Boolean))];
}

/**
 * The theme a folder belongs to according to the plugin's records, or
 * undefined when unknown. A record only counts while the installed manifest
 * still has the version the plugin wrote; otherwise the theme was replaced
 * outside the plugin since.
 */
export function recordedOwner(
	folder: string,
	manifest: InstalledManifest | undefined,
	records: InstallRecords,
): InstallRecord | undefined {
	const record = records[folder];
	if (!record || !manifest || record.manifestVersion !== manifest.version) {
		return undefined;
	}
	return record;
}

/**
 * The records as they apply to the current index. The archive occasionally
 * merges a theme into another (a renamed or transferred repository), and the
 * old id disappears. A record naming an id the index no longer has moves to
 * the theme that installs into that folder, when exactly one does; otherwise
 * it's left out, and the folder is identified by its manifest instead. The
 * stored records are never changed.
 */
export function resolveRecords(
	records: InstallRecords,
	themes: readonly ArchiveTheme[],
): InstallRecords {
	const ids = new Set(themes.map((t) => t.id));
	let owners: Map<string, string[]> | undefined;
	const resolved: Record<string, InstallRecord> = {};
	for (const [folder, record] of Object.entries(records)) {
		if (ids.has(record.themeId)) {
			resolved[folder] = record;
			continue;
		}
		owners ??= folderOwners(themes);
		const [owner, ...others] = owners.get(folder) ?? [];
		if (owner && others.length === 0) {
			resolved[folder] = { ...record, themeId: owner };
		}
	}
	return resolved;
}

/** Folder name → the ids of the themes that would install into it. */
function folderOwners(themes: readonly ArchiveTheme[]): Map<string, string[]> {
	const owners = new Map<string, string[]>();
	for (const theme of themes) {
		for (const folder of candidateFolders(theme)) {
			const ids = owners.get(folder) ?? [];
			ids.push(theme.id);
			owners.set(folder, ids);
		}
	}
	return owners;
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

	/** Installs a version into `folder`, replacing what's there. */
	async install(
		theme: ArchiveTheme,
		version: ArchiveVersion,
		folder: string,
	): Promise<InstallRecord> {
		// Download (and verify) everything before touching the vault.
		const files = await this.client.fetchVersion(theme, version);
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
			themeId: theme.id,
			version: version.version,
			manifestVersion: String(manifest.version),
			installedAt: this.now().toISOString(),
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

/**
 * Finds the theme's install, if any: the first candidate folder that is
 * installed and not recorded as belonging to a different theme (two archived
 * themes can share a name).
 */
export function installedState(
	theme: ArchiveTheme,
	host: ThemeHost,
	records: InstallRecords,
): InstalledState | null {
	const installed = host.installedThemes();
	for (const folder of candidateFolders(theme)) {
		const manifest = installed[folder];
		if (!manifest) continue;
		const owner = recordedOwner(folder, manifest, records);
		if (owner && owner.themeId !== theme.id) continue;

		const state: InstalledState = {
			folder,
			active: host.activeTheme() === folder,
		};
		if (manifest.version) state.manifestVersion = manifest.version;
		if (owner) {
			// Installed by this plugin and not changed since.
			state.version = owner.version;
		} else if (
			manifest.version &&
			theme.versions.some((v) => v.version === manifest.version)
		) {
			// Installed elsewhere (e.g. Obsidian's theme browser).
			state.version = manifest.version;
		}
		return state;
	}
	return null;
}

/** Where installing the theme writes to: its existing install, or its current name. */
export function installTarget(
	theme: ArchiveTheme,
	host: ThemeHost,
	records: InstallRecords,
): { folder: string; replacesThemeId?: string } {
	const state = installedState(theme, host, records);
	if (state) return { folder: state.folder };
	const folder = themeFolderName(theme);
	const owner = recordedOwner(
		folder,
		host.installedThemes()[folder],
		records,
	);
	return owner ? { folder, replacesThemeId: owner.themeId } : { folder };
}

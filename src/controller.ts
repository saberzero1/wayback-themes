import type { IndexRepository, IndexResult } from './archive/cache';
import type { ArchiveClient } from './archive/client';
import type { ArchiveTheme, ArchiveVersion } from './archive/types';
import type { PluginData, WaybackSettings } from './settings';
import {
	installedState,
	type InstalledState,
	type InstallRecords,
	installTarget,
	resolveRecords,
	type ThemeInstaller,
} from './themes/installer';
import type { ThemeHost } from './themes/theme-host';
import {
	currentVersion,
	isVersionSupported,
	visibleVersions,
} from './themes/version';

const HOUR_MS = 60 * 60 * 1000;

export interface ControllerDeps {
	client: ArchiveClient;
	repository: IndexRepository;
	installer: ThemeInstaller;
	host: ThemeHost;
	appVersion: string;
	data: PluginData;
	save: (data: PluginData) => Promise<void>;
}

/**
 * Everything the UI does goes through here: loading the index, installing
 * versions, switching themes, and reading what's installed.
 */
export class ThemeController {
	readonly client: ArchiveClient;
	readonly appVersion: string;
	private readonly deps: ControllerDeps;
	/** Install folders with an install in progress. */
	private readonly busy = new Set<string>();
	/** `resolveRecords()`, for the index and records it was computed from. */
	private resolved: {
		themes: readonly ArchiveTheme[];
		source: InstallRecords;
		records: InstallRecords;
	} | null = null;

	constructor(deps: ControllerDeps) {
		this.deps = deps;
		this.client = deps.client;
		this.appVersion = deps.appVersion;
	}

	get settings(): WaybackSettings {
		return this.deps.data.settings;
	}

	async updateSettings(changes: Partial<WaybackSettings>): Promise<void> {
		Object.assign(this.deps.data.settings, changes);
		await this.deps.save(this.deps.data);
	}

	loadIndex(force = false): Promise<IndexResult> {
		return this.deps.repository.get({
			maxAgeMs: this.settings.cacheHours * HOUR_MS,
			force,
		});
	}

	cachedIndex(): IndexResult | null {
		return this.deps.repository.peek();
	}

	versionsOf(theme: ArchiveTheme): ArchiveVersion[] {
		return visibleVersions(
			theme,
			this.appVersion,
			this.settings.showUnsupported,
		);
	}

	/** The version Obsidian installs, else the highest offered (see currentVersion). */
	currentVersionOf(theme: ArchiveTheme): ArchiveVersion | undefined {
		return currentVersion(
			theme,
			this.appVersion,
			this.settings.showUnsupported,
		);
	}

	isSupported(version: ArchiveVersion): boolean {
		return isVersionSupported(version, this.appVersion);
	}

	stateOf(theme: ArchiveTheme): InstalledState | null {
		return installedState(theme, this.deps.host, this.records());
	}

	/** The install records, with ids of merged themes carried over. */
	private records(): InstallRecords {
		const source = this.deps.data.installed;
		const themes = this.cachedIndex()?.index.themes;
		if (!themes) return source;
		if (
			this.resolved?.themes !== themes ||
			this.resolved.source !== source
		) {
			this.resolved = {
				themes,
				source,
				records: resolveRecords(source, themes),
			};
		}
		return this.resolved.records;
	}

	installedIds(themes: readonly ArchiveTheme[]): Set<string> {
		return new Set(
			themes.filter((t) => this.stateOf(t) !== null).map((t) => t.id),
		);
	}

	/**
	 * The id of a different theme that installing this one would replace,
	 * when two themes share a name and the other one is installed.
	 */
	replacedThemeId(theme: ArchiveTheme): string | undefined {
		return installTarget(theme, this.deps.host, this.records())
			.replacesThemeId;
	}

	isInstalling(theme: ArchiveTheme): boolean {
		const { folder } = installTarget(theme, this.deps.host, this.records());
		return this.busy.has(folder);
	}

	/**
	 * Installs a version into the theme's existing folder (or a new one named
	 * after it), replacing what's there. Refuses while another install into
	 * the same folder is still running.
	 */
	async install(
		theme: ArchiveTheme,
		version: ArchiveVersion,
	): Promise<InstalledState> {
		const { folder } = installTarget(theme, this.deps.host, this.records());
		if (this.busy.has(folder)) {
			throw new Error(`${theme.name} is already being installed.`);
		}
		this.busy.add(folder);
		try {
			const record = await this.deps.installer.install(
				theme,
				version,
				folder,
			);
			this.deps.data.installed[folder] = record;
			this.resolved = null;
			await this.deps.save(this.deps.data);
			return {
				folder,
				version: record.version,
				manifestVersion: record.manifestVersion,
				active: this.deps.host.activeTheme() === folder,
			};
		} finally {
			this.busy.delete(folder);
		}
	}

	/** Makes an installed theme the active theme. */
	activate(theme: ArchiveTheme): void {
		const state = this.stateOf(theme);
		if (!state) throw new Error(`${theme.name} isn't installed.`);
		this.deps.host.activate(state.folder);
	}
}

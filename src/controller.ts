import type { IndexRepository, IndexResult } from './archive/cache';
import type { ArchiveClient } from './archive/client';
import type { ArchiveTheme, ArchiveVersion } from './archive/types';
import type { PluginData, WaybackSettings } from './settings';
import {
	installedState,
	type InstalledState,
	type ThemeInstaller,
} from './themes/installer';
import type { ThemeHost } from './themes/theme-host';
import { isVersionSupported, visibleVersions } from './themes/version';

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

	isSupported(version: ArchiveVersion): boolean {
		return isVersionSupported(version, this.appVersion);
	}

	stateOf(theme: ArchiveTheme): InstalledState | null {
		return installedState(theme, this.deps.host, this.deps.data.installed);
	}

	installedIds(themes: readonly ArchiveTheme[]): Set<string> {
		return new Set(
			themes.filter((t) => this.stateOf(t) !== null).map((t) => t.id),
		);
	}

	/** Installs a version, replacing whatever is in the theme's folder. */
	async install(
		theme: ArchiveTheme,
		version: ArchiveVersion,
	): Promise<InstalledState> {
		const { folder, record } = await this.deps.installer.install(
			theme,
			version,
		);
		this.deps.data.installed[folder] = record;
		await this.deps.save(this.deps.data);
		return {
			folder,
			version: record.version,
			manifestVersion: record.manifestVersion,
			active: this.deps.host.activeTheme() === folder,
		};
	}

	/** Makes an installed theme the active theme. */
	activate(theme: ArchiveTheme): void {
		const state = this.stateOf(theme);
		if (!state) throw new Error(`${theme.name} isn't installed.`);
		this.deps.host.activate(state.folder);
	}
}

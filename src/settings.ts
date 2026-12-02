import type { InstallRecord } from './themes/installer';

export interface WaybackSettings {
	/** Offer versions whose `minAppVersion` is newer than this Obsidian. */
	showUnsupported: boolean;
	/** Load theme screenshots in the browser. */
	showScreenshots: boolean;
	/** Re-download the archive index when the cached copy is older than this. */
	cacheHours: number;
	/** Ask before replacing an installed theme with another version. */
	confirmReplace: boolean;
}

export const DEFAULT_SETTINGS: WaybackSettings = {
	showUnsupported: false,
	showScreenshots: true,
	cacheHours: 24,
	confirmReplace: true,
};

/** Everything saved in the plugin's `data.json`. */
export interface PluginData {
	settings: WaybackSettings;
	/** Themes this plugin installed, by install folder. */
	installed: Record<string, InstallRecord>;
}

function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRecord(value: unknown): value is InstallRecord {
	return (
		isObject(value) &&
		typeof value.themeId === 'string' &&
		typeof value.version === 'string' &&
		typeof value.manifestVersion === 'string' &&
		typeof value.installedAt === 'string'
	);
}

export const CACHE_HOURS_MIN = 1;
export const CACHE_HOURS_MAX = 24 * 30;

export function clampCacheHours(value: number): number {
	if (!Number.isFinite(value)) return DEFAULT_SETTINGS.cacheHours;
	return Math.min(
		CACHE_HOURS_MAX,
		Math.max(CACHE_HOURS_MIN, Math.round(value)),
	);
}

/** Fills in defaults and drops anything malformed from saved data. */
export function normalizeData(raw: unknown): PluginData {
	const data = isObject(raw) ? raw : {};
	const saved = isObject(data.settings) ? data.settings : {};
	const bool = (key: keyof WaybackSettings): boolean => {
		const value = saved[key];
		return typeof value === 'boolean'
			? value
			: (DEFAULT_SETTINGS[key] as boolean);
	};
	const installed: Record<string, InstallRecord> = {};
	if (isObject(data.installed)) {
		for (const [folder, record] of Object.entries(data.installed)) {
			if (isRecord(record)) installed[folder] = record;
		}
	}
	return {
		settings: {
			showUnsupported: bool('showUnsupported'),
			showScreenshots: bool('showScreenshots'),
			confirmReplace: bool('confirmReplace'),
			cacheHours:
				typeof saved.cacheHours === 'number'
					? clampCacheHours(saved.cacheHours)
					: DEFAULT_SETTINGS.cacheHours,
		},
		installed,
	};
}

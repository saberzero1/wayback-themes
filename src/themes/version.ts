import type { ArchiveTheme, ArchiveVersion } from '../archive/types';

/** Parses `x.y.z` (with optional leading `v` and trailing pre-release) into numbers. */
export function parseSemver(version: string): number[] | null {
	const match = /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?/.exec(version.trim());
	if (!match) return null;
	return [match[1], match[2], match[3]].map((p) => Number(p ?? 0));
}

/**
 * Compares two dotted versions numerically. Returns a negative number when
 * `a` is older, positive when newer, 0 when equal or not comparable.
 */
export function compareVersions(a: string, b: string): number {
	const pa = parseSemver(a);
	const pb = parseSemver(b);
	if (!pa || !pb) return 0;
	for (let i = 0; i < 3; i++) {
		const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
		if (diff !== 0) return diff;
	}
	return 0;
}

/**
 * Whether this Obsidian version meets the version's `minAppVersion`.
 * A missing or unparseable requirement counts as supported.
 */
export function isVersionSupported(
	version: ArchiveVersion,
	appVersion: string,
): boolean {
	if (!version.minAppVersion) return true;
	return compareVersions(appVersion, version.minAppVersion) >= 0;
}

/** Whether an archive version directory is a real release number (not a snapshot). */
export function isReleaseVersion(version: string): boolean {
	return parseSemver(version) !== null;
}

/** The versions to offer, highest version number first. */
export function visibleVersions(
	theme: ArchiveTheme,
	appVersion: string,
	showUnsupported: boolean,
): ArchiveVersion[] {
	const versions = showUnsupported
		? theme.versions
		: theme.versions.filter((v) => isVersionSupported(v, appVersion));
	return [...versions].reverse();
}

/**
 * The version to present as the theme's current one: the version Obsidian
 * installs (`latest`) when it's offered, else the highest offered version.
 * Version numbers alone can mislead: a theme that moved repositories, or
 * whose author restarted its numbering, can have a higher-numbered old copy.
 */
export function currentVersion(
	theme: ArchiveTheme,
	appVersion: string,
	showUnsupported: boolean,
): ArchiveVersion | undefined {
	const versions = visibleVersions(theme, appVersion, showUnsupported);
	return versions.find((v) => v.version === theme.latest) ?? versions[0];
}

/** The current version this Obsidian can run (see currentVersion), if any. */
export function latestSupportedVersion(
	theme: ArchiveTheme,
	appVersion: string,
): ArchiveVersion | undefined {
	return currentVersion(theme, appVersion, false);
}

/** The date of the theme's most recent archived version, for sorting. */
export function lastUpdated(theme: ArchiveTheme): string {
	let latest = '';
	for (const v of theme.versions) {
		if (v.date && v.date > latest) latest = v.date;
	}
	return latest;
}

/** Whether using the version makes Obsidian load files from other sites. */
export function loadsRemoteResources(version: ArchiveVersion): boolean {
	return (version.remoteHosts?.length ?? 0) > 0;
}

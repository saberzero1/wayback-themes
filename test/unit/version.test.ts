import { describe, expect, it } from 'vitest';
import type { ArchiveTheme, ArchiveVersion } from '../../src/archive/types';
import {
	compareVersions,
	currentVersion,
	isReleaseVersion,
	isVersionSupported,
	lastUpdated,
	loadsRemoteResources,
	latestSupportedVersion,
	parseSemver,
	visibleVersions,
} from '../../src/themes/version';

const v = (
	version: string,
	minAppVersion?: string,
	date?: string,
): ArchiveVersion => ({
	version,
	cssFile: 'theme.css',
	hasManifest: true,
	...(minAppVersion ? { minAppVersion } : {}),
	...(date ? { date } : {}),
});

const theme = (versions: ArchiveVersion[]): ArchiveTheme => ({
	id: 't',
	name: 'T',
	formerNames: [],
	author: 'a',
	repo: 'a/t',
	repos: ['a/t'],
	status: 'listed',
	repoGone: false,
	modes: [],
	screenshot: null,
	previews: { desktop: [], mobile: [] },
	versions,
});

describe('parseSemver', () => {
	it.each([
		['1.2.3', [1, 2, 3]],
		['v1.2', [1, 2, 0]],
		['2', [2, 0, 0]],
		['1.0.0-beta.1', [1, 0, 0]],
		['legacy-20200101', null],
		['', null],
	])('%s', (input, expected) => {
		expect(parseSemver(input)).toEqual(expected);
	});
});

describe('compareVersions', () => {
	it('compares numerically', () => {
		expect(compareVersions('1.10.0', '1.9.9')).toBeGreaterThan(0);
		expect(compareVersions('0.16.0', '1.0.0')).toBeLessThan(0);
		expect(compareVersions('1.0', '1.0.0')).toBe(0);
	});
	it('treats unparseable versions as equal', () => {
		expect(compareVersions('legacy-1', '1.0.0')).toBe(0);
	});
});

describe('isVersionSupported', () => {
	it('checks minAppVersion against the app version', () => {
		expect(isVersionSupported(v('1.0.0', '1.5.0'), '1.5.0')).toBe(true);
		expect(isVersionSupported(v('1.0.0', '1.5.1'), '1.5.0')).toBe(false);
	});
	it('accepts missing or odd requirements', () => {
		expect(isVersionSupported(v('1.0.0'), '0.1.0')).toBe(true);
		expect(isVersionSupported(v('1.0.0', 'latest'), '0.1.0')).toBe(true);
	});
});

describe('isReleaseVersion', () => {
	it('distinguishes releases from snapshots', () => {
		expect(isReleaseVersion('1.2.3')).toBe(true);
		expect(isReleaseVersion('legacy-20200101')).toBe(false);
		expect(isReleaseVersion('quartz-abc123')).toBe(false);
	});
});

describe('visibleVersions', () => {
	const t = theme([
		v('1.0.0', '0.16.0'),
		v('2.0.0', '1.0.0'),
		v('3.0.0', '9.0.0'),
	]);

	it('returns supported versions newest first', () => {
		expect(
			visibleVersions(t, '1.5.0', false).map((x) => x.version),
		).toEqual(['2.0.0', '1.0.0']);
	});
	it('includes unsupported versions when asked', () => {
		expect(visibleVersions(t, '1.5.0', true).map((x) => x.version)).toEqual(
			['3.0.0', '2.0.0', '1.0.0'],
		);
	});
	it('finds the latest supported version', () => {
		expect(latestSupportedVersion(t, '1.5.0')?.version).toBe('2.0.0');
		expect(latestSupportedVersion(t, '0.15.0')).toBeUndefined();
	});
});

describe('currentVersion', () => {
	// A theme whose author restarted the numbering: 1.1.8 is what Obsidian
	// installs, 3.301 is an old copy from a previous repository.
	const t: ArchiveTheme = {
		...theme([v('1.1.7'), v('1.1.8', '1.0.0'), v('3.301')]),
		latest: '1.1.8',
	};

	it("prefers the archive's latest over the highest version", () => {
		expect(currentVersion(t, '1.5.0', false)?.version).toBe('1.1.8');
		expect(latestSupportedVersion(t, '1.5.0')?.version).toBe('1.1.8');
	});
	it('falls back to the highest offered version', () => {
		// latest needs a newer Obsidian and unsupported versions are hidden.
		expect(currentVersion(t, '0.15.0', false)?.version).toBe('3.301');
		expect(currentVersion(t, '0.15.0', true)?.version).toBe('1.1.8');
		const noLatest = theme([v('1.1.8'), v('3.301')]);
		expect(currentVersion(noLatest, '1.5.0', false)?.version).toBe('3.301');
	});
});

describe('lastUpdated', () => {
	it('is the newest version date', () => {
		const t = theme([
			v('1', undefined, '2022-01-01'),
			v('2', undefined, '2021-01-01'),
			v('3'),
		]);
		expect(lastUpdated(t)).toBe('2022-01-01');
		expect(lastUpdated(theme([v('1')]))).toBe('');
	});
});

describe('loadsRemoteResources', () => {
	it('is true only when the version lists remote hosts', () => {
		expect(
			loadsRemoteResources({ ...v('1'), remoteHosts: ['a.com'] }),
		).toBe(true);
		expect(loadsRemoteResources({ ...v('1'), remoteHosts: [] })).toBe(
			false,
		);
		expect(loadsRemoteResources(v('1'))).toBe(false);
	});
});

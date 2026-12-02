import { describe, expect, it } from 'vitest';
import { ArchiveClient } from '../../src/archive/client';
import { parseIndex } from '../../src/archive/parse';
import type { ArchiveTheme } from '../../src/archive/types';
import {
	buildManifest,
	installedState,
	type InstallRecord,
	ThemeInstaller,
	themeFolderName,
} from '../../src/themes/installer';
import { FakeThemeHost, MemoryAdapter } from '../helpers/fakes';
import {
	FIXTURE_BASE_URL,
	fixtureHttp,
	fixtureText,
} from '../helpers/fixture-archive';

const index = parseIndex(JSON.parse(fixtureText('index.json')));
const theme = (id: string) => index.byId.get(id)!;
const aurora = theme('aurora');

function setup() {
	const adapter = new MemoryAdapter();
	const host = new FakeThemeHost(adapter);
	const client = new ArchiveClient(fixtureHttp(), FIXTURE_BASE_URL);
	const installer = new ThemeInstaller(
		adapter,
		host,
		client,
		'1.8.0',
		() => new Date('2026-12-02T00:00:00Z'),
	);
	return { adapter, host, installer };
}

describe('themeFolderName', () => {
	const named = (name: string): ArchiveTheme => ({ ...aurora, name });
	it('uses the community-list name', () => {
		expect(themeFolderName(theme('rose-pine'))).toBe('Rosé Pine');
	});
	it('strips characters that are invalid in file names', () => {
		expect(themeFolderName(named('A/B: "C"?'))).toBe('AB C');
		expect(themeFolderName(named('Trailing. '))).toBe('Trailing');
	});
	it('falls back to the id', () => {
		expect(themeFolderName(named('???'))).toBe('aurora');
	});
});

describe('buildManifest', () => {
	it('keeps the archived manifest and sets name and version', () => {
		const m = buildManifest(
			aurora,
			aurora.versions[2]!,
			{
				name: 'Old',
				version: 'x',
				minAppVersion: '1.0.0',
				author: 'Alice',
				fundingUrl: 'f',
			},
			'Aurora',
			'1.8.0',
		);
		expect(m).toEqual({
			name: 'Aurora',
			version: '2.0.0',
			minAppVersion: '1.0.0',
			author: 'Alice',
			authorUrl: 'https://github.com/alice/aurora-theme',
			fundingUrl: 'f',
		});
	});
	it('gives snapshots a 0.0.0 version and fills in defaults', () => {
		const m = buildManifest(
			aurora,
			aurora.versions[0]!,
			null,
			'Aurora',
			'1.8.0',
		);
		expect(m).toEqual({
			name: 'Aurora',
			version: '0.0.0',
			minAppVersion: '0.16.0',
			author: 'alice',
			authorUrl: 'https://github.com/alice/aurora-theme',
		});
	});
	it('lowers a minAppVersion newer than this Obsidian', () => {
		const m = buildManifest(
			aurora,
			aurora.versions[3]!,
			{ minAppVersion: '99.0.0' },
			'Aurora',
			'1.8.0',
		);
		expect(m.minAppVersion).toBe('1.8.0');
	});
	it("doesn't link to a deleted repository", () => {
		const paper = theme('old-paper');
		expect(
			buildManifest(paper, paper.versions[0]!, null, 'Old Paper', '1.8.0')
				.authorUrl,
		).toBeUndefined();
	});
});

describe('ThemeInstaller', () => {
	it('writes theme.css and manifest.json into the theme folder', async () => {
		const { adapter, host, installer } = setup();
		const { folder, record } = await installer.install(
			aurora,
			aurora.versions[1]!,
		);
		expect(folder).toBe('Aurora');
		expect(adapter.dirs).toEqual(
			new Set(['.obsidian/themes', '.obsidian/themes/Aurora']),
		);
		expect(adapter.text('.obsidian/themes/Aurora/theme.css')).toBe(
			fixtureText('themes/aurora/1.0.0/theme.css'),
		);
		expect(
			JSON.parse(adapter.text('.obsidian/themes/Aurora/manifest.json')!),
		).toMatchObject({ name: 'Aurora', version: '1.0.0' });
		expect(record).toEqual({
			themeId: 'aurora',
			version: '1.0.0',
			manifestVersion: '1.0.0',
			installedAt: '2026-12-02T00:00:00.000Z',
		});
		expect(host.refreshes).toBe(1);
	});

	it('installs pre-0.16 obsidian.css as theme.css', async () => {
		const { adapter, installer } = setup();
		await installer.install(
			theme('old-paper'),
			theme('old-paper').versions[0]!,
		);
		expect(adapter.text('.obsidian/themes/Old Paper/theme.css')).toBe(
			fixtureText('themes/old-paper/legacy-20200601/obsidian.css'),
		);
	});

	it('writes nothing when the download fails', async () => {
		const adapter = new MemoryAdapter();
		const client = new ArchiveClient(
			fixtureHttp({ 'themes/aurora/1.0.0/theme.css': 404 }),
			FIXTURE_BASE_URL,
		);
		const installer = new ThemeInstaller(
			adapter,
			new FakeThemeHost(adapter),
			client,
			'1.8.0',
		);
		await expect(
			installer.install(aurora, aurora.versions[1]!),
		).rejects.toThrow(/404/);
		expect(adapter.files.size).toBe(0);
		expect(adapter.dirs.size).toBe(0);
	});
});

describe('installedState', () => {
	const record = (r: Partial<InstallRecord>): InstallRecord => ({
		themeId: 'aurora',
		version: 'legacy-20210101',
		manifestVersion: '0.0.0',
		installedAt: '',
		...r,
	});

	it('is null when the theme is not installed', () => {
		expect(installedState(aurora, new FakeThemeHost(), {})).toBeNull();
	});

	it('identifies a version installed by the plugin', () => {
		const host = new FakeThemeHost();
		host.themes.Aurora = { version: '0.0.0' };
		host.active = 'Aurora';
		expect(installedState(aurora, host, { Aurora: record({}) })).toEqual({
			folder: 'Aurora',
			version: 'legacy-20210101',
			manifestVersion: '0.0.0',
			active: true,
		});
	});

	it('identifies a version installed elsewhere by its manifest version', () => {
		const host = new FakeThemeHost();
		host.themes.Aurora = { version: '2.0.0' };
		// The record is stale: the theme was updated outside the plugin.
		expect(installedState(aurora, host, { Aurora: record({}) })).toEqual({
			folder: 'Aurora',
			version: '2.0.0',
			manifestVersion: '2.0.0',
			active: false,
		});
	});

	it('leaves the version unknown when it matches nothing in the archive', () => {
		const host = new FakeThemeHost();
		host.themes.Aurora = { version: '9.9.9' };
		expect(installedState(aurora, host, {})?.version).toBeUndefined();
		host.themes.Aurora = {};
		expect(installedState(aurora, host, {})).toEqual({
			folder: 'Aurora',
			active: false,
		});
	});
});

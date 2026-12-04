import { describe, expect, it } from 'vitest';
import { IndexRepository } from '../../src/archive/cache';
import { ArchiveClient } from '../../src/archive/client';
import { ThemeController } from '../../src/controller';
import { normalizeData, type PluginData } from '../../src/settings';
import { ThemeInstaller } from '../../src/themes/installer';
import { FakeThemeHost, MemoryAdapter, MemoryStore } from '../helpers/fakes';
import {
	FIXTURE_BASE_URL,
	fixtureHttp,
	readFixtureFiles,
} from '../helpers/fixture-archive';

function setup(http = fixtureHttp()) {
	const adapter = new MemoryAdapter();
	const host = new FakeThemeHost(adapter);
	const client = new ArchiveClient(http, FIXTURE_BASE_URL, null);
	const saved: PluginData[] = [];
	const controller = new ThemeController({
		client,
		repository: new IndexRepository(client, new MemoryStore()),
		installer: new ThemeInstaller(adapter, host, client, '1.8.0'),
		host,
		appVersion: '1.8.0',
		data: normalizeData({}),
		save: async (d) => {
			saved.push(structuredClone(d));
		},
	});
	return { controller, host, saved, http };
}

describe('ThemeController', () => {
	it('loads the index once within the cache window', async () => {
		const { controller, http } = setup();
		expect(controller.cachedIndex()).toBeNull();
		await controller.loadIndex();
		await controller.loadIndex();
		expect(http.requests).toHaveLength(1);
		await controller.loadIndex(true);
		expect(http.requests).toHaveLength(2);
		expect(controller.cachedIndex()?.index.themes).toHaveLength(5);
	});

	it('hides unsupported versions until the setting is on', async () => {
		const { controller, saved } = setup();
		const aurora = (await controller.loadIndex()).index.byId.get('aurora')!;
		expect(controller.versionsOf(aurora).map((v) => v.version)).toEqual([
			'2.0.0',
			'1.0.0',
			'legacy-20210101',
		]);
		expect(controller.isSupported(aurora.versions[3]!)).toBe(false);
		await controller.updateSettings({ showUnsupported: true });
		expect(controller.settings.showUnsupported).toBe(true);
		expect(saved.at(-1)?.settings.showUnsupported).toBe(true);
		expect(controller.versionsOf(aurora)[0]?.version).toBe('3.0.0');
	});

	it("presents the archive's latest as the current version", async () => {
		const { controller } = setup();
		const aurora = (await controller.loadIndex()).index.byId.get('aurora')!;
		// The fixture's latest is 1.0.0, below the higher-numbered 2.0.0.
		expect(controller.currentVersionOf(aurora)?.version).toBe('1.0.0');
		const { latest: _, ...noLatest } = aurora;
		expect(controller.currentVersionOf(noLatest)?.version).toBe('2.0.0');
		// A latest this Obsidian can't run falls back to the highest offered.
		expect(
			controller.currentVersionOf({ ...aurora, latest: '3.0.0' })
				?.version,
		).toBe('2.0.0');
	});

	it('installs, records and activates a theme', async () => {
		const { controller, host, saved } = setup();
		const { index } = await controller.loadIndex();
		const aurora = index.byId.get('aurora')!;
		expect(controller.stateOf(aurora)).toBeNull();
		expect(() => controller.activate(aurora)).toThrow(/isn't installed/);

		const state = await controller.install(aurora, aurora.versions[0]!);
		expect(state).toEqual({
			folder: 'Aurora',
			version: 'legacy-20210101',
			manifestVersion: '0.0.0',
			active: false,
		});
		expect(saved.at(-1)?.installed.Aurora?.version).toBe('legacy-20210101');
		expect(controller.stateOf(aurora)?.version).toBe('legacy-20210101');
		expect(controller.installedIds(index.themes)).toEqual(
			new Set(['aurora']),
		);

		controller.activate(aurora);
		expect(host.active).toBe('Aurora');
		expect(controller.stateOf(aurora)?.active).toBe(true);
	});

	it('refuses a second install into the same folder while one is running', async () => {
		const { controller } = setup();
		const aurora = (await controller.loadIndex()).index.byId.get('aurora')!;
		const first = controller.install(aurora, aurora.versions[1]!);
		expect(controller.isInstalling(aurora)).toBe(true);
		await expect(
			controller.install(aurora, aurora.versions[2]!),
		).rejects.toThrow(/already being installed/);
		await expect(first).resolves.toMatchObject({ version: '1.0.0' });
		expect(controller.isInstalling(aurora)).toBe(false);
		// The lock is released after a failure too.
		await expect(
			controller.install(aurora, aurora.versions[2]!),
		).resolves.toMatchObject({
			version: '2.0.0',
		});
	});

	it('releases the lock when an install fails', async () => {
		const { controller, http } = setup();
		const aurora = (await controller.loadIndex()).index.byId.get('aurora')!;
		await expect(
			controller.install(aurora, {
				version: '9.9.9',
				cssFile: 'theme.css',
				hasManifest: false,
			}),
		).rejects.toThrow(/404/);
		expect(controller.isInstalling(aurora)).toBe(false);
		expect(http.requests.length).toBeGreaterThan(1);
	});

	it('replaces an install under a former name in place', async () => {
		const { controller, host } = setup();
		const aurora = (await controller.loadIndex()).index.byId.get('aurora')!;
		host.themes['Northern Lights'] = { version: '1.0.0' };
		expect(controller.stateOf(aurora)).toMatchObject({
			folder: 'Northern Lights',
			version: '1.0.0',
		});
		const state = await controller.install(aurora, aurora.versions[2]!);
		expect(state.folder).toBe('Northern Lights');
		expect(host.themes.Aurora).toBeUndefined();
		expect(host.themes['Northern Lights']?.version).toBe('2.0.0');
	});

	it('carries a record over when the archive merged its theme into another', async () => {
		const { controller, host } = setup();
		const { index } = await controller.loadIndex();
		const aurora = index.byId.get('aurora')!;
		host.themes.Aurora = { version: '0.0.0' };
		// Installed by an older index, under an id that was merged into aurora.
		const record = {
			themeId: 'aurora-merged',
			version: 'legacy-20210101',
			manifestVersion: '0.0.0',
			installedAt: '',
		};
		(
			controller as unknown as { deps: { data: PluginData } }
		).deps.data.installed = { Aurora: record };
		expect(controller.stateOf(aurora)).toMatchObject({
			folder: 'Aurora',
			version: 'legacy-20210101',
		});
		expect(controller.replacedThemeId(aurora)).toBeUndefined();
		expect(record.themeId).toBe('aurora-merged');
	});

	it('reports when installing would replace a different theme with the same name', async () => {
		// Serve aurora's 2.0.0 files as the twin's.
		const twinFiles = Object.fromEntries(
			[...readFixtureFiles()]
				.filter(([path]) => path.startsWith('themes/aurora/2.0.0/'))
				.map(([path, bytes]) => [
					path.replace('aurora/', 'aurora-twin/'),
					bytes,
				]),
		);
		const { controller } = setup(fixtureHttp(twinFiles));
		const { index } = await controller.loadIndex();
		const aurora = index.byId.get('aurora')!;
		const twin = { ...aurora, id: 'aurora-twin', formerNames: [] };
		index.themes.push(twin);
		await controller.install(aurora, aurora.versions[1]!);
		expect(controller.stateOf(twin)).toBeNull();
		expect(controller.replacedThemeId(twin)).toBe('aurora');
		expect(controller.replacedThemeId(aurora)).toBeUndefined();
		await controller.install(twin, twin.versions[2]!);
		expect(controller.stateOf(twin)?.version).toBe('2.0.0');
		expect(controller.stateOf(aurora)).toBeNull();
	});
});

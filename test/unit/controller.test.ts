import { describe, expect, it } from 'vitest';
import { IndexRepository } from '../../src/archive/cache';
import { ArchiveClient } from '../../src/archive/client';
import { ThemeController } from '../../src/controller';
import { normalizeData, type PluginData } from '../../src/settings';
import { ThemeInstaller } from '../../src/themes/installer';
import { FakeThemeHost, MemoryAdapter, MemoryStore } from '../helpers/fakes';
import { FIXTURE_BASE_URL, fixtureHttp } from '../helpers/fixture-archive';

function setup() {
	const adapter = new MemoryAdapter();
	const host = new FakeThemeHost(adapter);
	const http = fixtureHttp();
	const client = new ArchiveClient(http, FIXTURE_BASE_URL);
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
		expect(controller.cachedIndex()?.index.themes).toHaveLength(4);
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
});

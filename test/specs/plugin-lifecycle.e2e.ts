import { browser, expect } from '@wdio/globals';
import { PLUGIN_ID } from './helpers';

describe('Plugin lifecycle', function () {
	before(async function () {
		await browser.reloadObsidian({ vault: 'test-vault' });
	});

	it('loads', async function () {
		const loaded = await browser.executeObsidian(({ app }, id) => {
			const plugins = (
				app as unknown as {
					plugins: { getPlugin(id: string): unknown };
				}
			).plugins;
			return plugins.getPlugin(id) != null;
		}, PLUGIN_ID);
		expect(loaded).toBe(true);
	});

	it('registers its commands', async function () {
		const commands = await browser.executeObsidian(({ app }, id) => {
			const all = (
				app as unknown as {
					commands: { commands: Record<string, unknown> };
				}
			).commands.commands;
			return Object.keys(all)
				.filter((c) => c.startsWith(`${id}:`))
				.sort();
		}, PLUGIN_ID);
		expect(commands).toEqual([
			`${PLUGIN_ID}:open-theme-browser`,
			`${PLUGIN_ID}:refresh-archive-index`,
		]);
	});

	it('unloads and loads again cleanly', async function () {
		const reloaded = await browser.executeObsidian(async ({ app }, id) => {
			const plugins = (
				app as unknown as {
					plugins: {
						disablePlugin(id: string): Promise<void>;
						enablePlugin(id: string): Promise<void>;
						getPlugin(id: string): unknown;
					};
				}
			).plugins;
			await plugins.disablePlugin(id);
			const gone = plugins.getPlugin(id) == null;
			await plugins.enablePlugin(id);
			return gone && plugins.getPlugin(id) != null;
		}, PLUGIN_ID);
		expect(reloaded).toBe(true);
	});
});

import { browser, expect } from '@wdio/globals';
import { PLUGIN_ID } from './helpers';

describe('Settings tab', function () {
	before(async function () {
		await browser.reloadObsidian({ vault: 'test-vault' });
		await browser.executeObsidian(({ app }, id) => {
			const setting = (
				app as unknown as {
					setting: { open(): void; openTabById(id: string): void };
				}
			).setting;
			setting.open();
			setting.openTabById(id);
		}, PLUGIN_ID);
	});

	it('renders every setting', async function () {
		const readNames = () =>
			browser.execute(() =>
				Array.from(
					document.querySelectorAll(
						'.modal.mod-settings .setting-item-name',
					),
					(el) => el.textContent ?? '',
				),
			);
		await browser.waitUntil(async () =>
			(await readNames()).includes('Source'),
		);
		const names = await readNames();
		expect(names).toEqual(
			expect.arrayContaining([
				'Theme browser',
				'Show unsupported versions',
				'Show screenshots',
				'Confirm before replacing',
				'Refresh interval',
				'Source',
			]),
		);
	});

	it('saves a toggled setting', async function () {
		const clicked = await browser.execute((name) => {
			const item = Array.from(
				document.querySelectorAll('.modal.mod-settings .setting-item'),
			).find(
				(el) =>
					el.querySelector('.setting-item-name')?.textContent ===
					name,
			);
			const toggle = item?.querySelector<HTMLElement>(
				'.checkbox-container',
			);
			toggle?.click();
			return toggle !== undefined && toggle !== null;
		}, 'Show screenshots');
		expect(clicked).toBe(true);
		await browser.waitUntil(async () => {
			const data = await browser.executeObsidian(async ({ app }, id) => {
				const plugin = (
					app as unknown as {
						plugins: {
							getPlugin(id: string): {
								loadData(): Promise<unknown>;
							};
						};
					}
				).plugins.getPlugin(id);
				return plugin.loadData();
			}, PLUGIN_ID);
			return (
				(data as { settings?: { showScreenshots?: boolean } } | null)
					?.settings?.showScreenshots === false
			);
		});
	});
});

import { browser, expect } from '@wdio/globals';
import {
	activeTheme,
	closeModals,
	installThemeManually,
	notices,
	openBrowser,
	openBrowserAt,
	PLUGIN_ID,
	readConfigFile,
	resetThemes,
	setPluginSettings,
	setStubFailures,
	stubArchive,
	takeStubRequests,
	themeFolders,
	confirmDialog,
} from './helpers';

/** The modal on top: the confirmation dialog, when one is open over the browser. */
function topModal() {
	return browser.$(
		'(//div[contains(@class,"modal-container")])[last()]//div[contains(@class,"modal-content")]',
	);
}

async function clickInstall(version: string): Promise<void> {
	const button = browser.$(`tr[data-version="${version}"] .wbt-install`);
	await button.waitForClickable();
	await button.click();
}

async function manifestOf(
	folder: string,
): Promise<Record<string, unknown> | null> {
	const text = await readConfigFile(`themes/${folder}/manifest.json`);
	return text ? (JSON.parse(text) as Record<string, unknown>) : null;
}

async function waitForManifestVersion(
	folder: string,
	version: string,
): Promise<void> {
	await browser.waitUntil(
		async () => (await manifestOf(folder))?.version === version,
		{
			timeoutMsg: `${folder} never reached version ${version}`,
		},
	);
}

async function appliedFixture(): Promise<string> {
	return browser.execute(() =>
		getComputedStyle(document.body).getPropertyValue('--wbt-fixture'),
	);
}

async function reloadPlugin(): Promise<void> {
	await browser.executeObsidian(async ({ app }, id) => {
		const plugins = (
			app as unknown as {
				plugins: {
					disablePlugin(id: string): Promise<void>;
					enablePlugin(id: string): Promise<void>;
				};
			}
		).plugins;
		await plugins.disablePlugin(id);
		await plugins.enablePlugin(id);
	}, PLUGIN_ID);
}

describe('Edge cases', function () {
	before(async function () {
		await browser.reloadObsidian({ vault: 'test-vault' });
		await stubArchive();
	});

	beforeEach(async function () {
		await closeModals();
		await stubArchive();
		await resetThemes();
		await setStubFailures({});
		await setPluginSettings({
			showUnsupported: false,
			confirmReplace: true,
		});
	});

	after(async function () {
		await closeModals();
	});

	it('updates the active theme live when another version is installed', async function () {
		await openBrowserAt('aurora');
		await clickInstall('1.0.0');
		await waitForManifestVersion('Aurora', '1.0.0');
		await browser.$('.wbt-use').click();
		await browser.waitUntil(async () =>
			(await appliedFixture()).includes('aurora@1.0.0'),
		);

		await clickInstall('2.0.0');
		await confirmDialog('Replace');
		await browser.waitUntil(
			async () => (await appliedFixture()).includes('aurora@2.0.0'),
			{
				timeoutMsg: 'The new version was not applied',
			},
		);
		expect(await activeTheme()).toBe('Aurora');
	});

	it("recognizes a theme installed by Obsidian's browser and asks before replacing it", async function () {
		await installThemeManually('Aurora', '1.0.0');
		await openBrowser();
		await expect(
			browser.$('.wbt-card[data-theme-id="aurora"] .wbt-badge-installed'),
		).toExist();

		await browser.$('.wbt-card[data-theme-id="aurora"]').click();
		await expect(browser.$('.wbt-installed')).toHaveText(
			expect.stringContaining('Version 1.0.0 is installed.'),
		);
		await expect(
			browser.$('tr[data-version="1.0.0"] .wbt-install'),
		).toHaveText('Reinstall');

		await clickInstall('2.0.0');
		await expect(
			browser.$(
				'//div[contains(@class,"modal-container")]//div[contains(@class,"modal-title")][normalize-space()="Replace Aurora?"]',
			),
		).toExist();
		await confirmDialog('Replace');
		await waitForManifestVersion('Aurora', '2.0.0');
		expect(await themeFolders()).toEqual(['Aurora']);
	});

	it('cancelling the confirmation leaves the theme alone', async function () {
		await installThemeManually('Aurora', '1.0.0');
		await openBrowserAt('aurora');
		await clickInstall('2.0.0');
		await confirmDialog('Cancel');
		expect((await manifestOf('Aurora'))?.version).toBe('1.0.0');
		await expect(
			browser.$('tr[data-version="2.0.0"] .wbt-install'),
		).toBeEnabled();
	});

	it('handles a manually installed version the archive does not know', async function () {
		await installThemeManually('Aurora', '9.9.9');
		await openBrowserAt('aurora');
		await expect(browser.$('.wbt-installed')).toHaveText(
			expect.stringContaining('Version 9.9.9 is installed.'),
		);
		await clickInstall('2.0.0');
		await expect(topModal()).toHaveText(
			expect.stringContaining('Version 9.9.9 is installed'),
		);
		await confirmDialog('Replace');
		await waitForManifestVersion('Aurora', '2.0.0');
	});

	it('replaces an install under a former name instead of duplicating it', async function () {
		await installThemeManually('Northern Lights', '1.0.0');
		await openBrowserAt('aurora');
		await expect(browser.$('.wbt-installed')).toHaveText(
			expect.stringContaining(
				'installed in the "Northern Lights" folder',
			),
		);
		await clickInstall('2.0.0');
		await confirmDialog('Replace');
		await waitForManifestVersion('Northern Lights', '2.0.0');
		expect(await themeFolders()).toEqual(['Northern Lights']);
	});

	it('skips the confirmation when the setting is off', async function () {
		await setPluginSettings({ confirmReplace: false });
		await installThemeManually('Aurora', '1.0.0');
		await openBrowserAt('aurora');
		await clickInstall('2.0.0');
		await waitForManifestVersion('Aurora', '2.0.0');
	});

	it('locks the other versions while an install runs', async function () {
		await openBrowserAt('aurora');
		// Hold the download so the install stays in progress.
		await browser.execute(() => {
			const w = window as unknown as {
				__wbtRelease?: () => void;
				__wbtStub: { files: unknown };
			};
			const plugin = (
				w as unknown as {
					app: {
						plugins: {
							getPlugin(id: string): {
								client: {
									http: (u: string) => Promise<unknown>;
								};
							};
						};
					};
				}
			).app.plugins.getPlugin('wayback-themes');
			const original = plugin.client.http;
			const held: (() => void)[] = [];
			plugin.client.http = (url) =>
				new Promise((resolve) =>
					held.push(() => resolve(original(url))),
				);
			// An install downloads several files in parallel: release them all.
			w.__wbtRelease = () => {
				plugin.client.http = original;
				for (const release of held.splice(0)) release();
			};
		});
		await clickInstall('1.0.0');
		await expect(
			browser.$('tr[data-version="1.0.0"] .wbt-install'),
		).toHaveText('Installing…');
		await expect(
			browser.$('tr[data-version="2.0.0"] .wbt-install'),
		).toBeDisabled();
		await expect(
			browser.$('tr[data-version="legacy-20210101"] .wbt-install'),
		).toBeDisabled();

		await browser.execute(() =>
			(window as unknown as { __wbtRelease: () => void }).__wbtRelease(),
		);
		await waitForManifestVersion('Aurora', '1.0.0');
		await expect(
			browser.$('tr[data-version="2.0.0"] .wbt-install'),
		).toBeEnabled();
	});

	it('writes nothing when a version is missing from the archive', async function () {
		await setStubFailures({ 'themes/aurora/2.0.0/theme.css': 404 });
		await openBrowserAt('aurora');
		await clickInstall('2.0.0');
		await browser.waitUntil(async () =>
			(await notices()).some((n) =>
				n.includes("Couldn't install Aurora 2.0.0"),
			),
		);
		expect(await themeFolders()).toEqual([]);
		await expect(browser.$('.wbt-installed')).not.toExist();
	});

	it('falls back to the mirror when GitHub fails', async function () {
		await takeStubRequests();
		await browser.execute(() => {
			const w = window as unknown as {
				app: {
					plugins: {
						getPlugin(id: string): {
							client: { http: (u: string) => Promise<unknown> };
						};
					};
				};
			};
			const plugin = w.app.plugins.getPlugin('wayback-themes');
			const original = plugin.client.http;
			plugin.client.http = (url) =>
				url.includes('raw.githubusercontent.com')
					? Promise.resolve({
							status: 503,
							arrayBuffer: new ArrayBuffer(0),
						})
					: original(url);
		});
		await openBrowserAt('aurora');
		await clickInstall('1.0.0');
		await waitForManifestVersion('Aurora', '1.0.0');
		const requests = await takeStubRequests();
		expect(
			requests.some((u) => u.startsWith('https://cdn.jsdelivr.net/')),
		).toBe(true);
	});

	it('shows an empty state for a theme with no supported version', async function () {
		await openBrowserAt('future-glass');
		await expect(browser.$('.wbt-detail .wbt-empty')).toHaveText(
			expect.stringContaining('No archived version'),
		);
		await expect(browser.$('.wbt-note')).toHaveText(
			expect.stringContaining('1 version requires'),
		);
	});

	it('opens the list for an unknown theme id', async function () {
		await openBrowserAt('does-not-exist');
		await browser.$('.wbt-grid').waitForExist();
		await expect(browser.$('.wbt-card[data-theme-id="aurora"]')).toExist();
	});

	it('explains when the archive is unreachable, and recovers', async function () {
		await browser.executeObsidian(({ app }, id) => {
			const plugin = (
				app as unknown as {
					plugins: {
						getPlugin(id: string): {
							controller: {
								deps: { repository: { current: unknown } };
							};
						};
					};
				}
			).plugins.getPlugin(id);
			plugin.controller.deps.repository.current = null;
		}, PLUGIN_ID);
		// Delete the disk cache too, so there's nothing to fall back to.
		await browser.executeObsidian(async ({ app }, id) => {
			const path = `${app.vault.configDir}/plugins/${id}/archive-index.json`;
			if (await app.vault.adapter.exists(path))
				await app.vault.adapter.remove(path);
		}, PLUGIN_ID);
		await setStubFailures({ 'index.json': 429 });

		await openBrowserAt();
		await expect(browser.$('.wbt-error')).toHaveText(
			expect.stringContaining('limiting requests from your network'),
		);

		await setStubFailures({});
		await browser.$('.wbt-error button').click();
		await browser.$('.wbt-grid').waitForExist();
	});

	it('caches the index on disk and reuses it after a restart', async function () {
		await openBrowser();
		await closeModals();
		expect(
			await readConfigFile(`plugins/${PLUGIN_ID}/archive-index.json`),
		).toContain('"aurora"');

		// A fresh plugin instance has nothing in memory; the index must come from disk.
		await reloadPlugin();
		await stubArchive();
		await takeStubRequests();
		await openBrowser();
		const requests = await takeStubRequests();
		expect(requests.filter((u) => u.endsWith('index.json'))).toEqual([]);
	});

	it('flags versions that load remote resources and asks before installing', async function () {
		await openBrowser();
		const badge = browser.$(
			'.wbt-card[data-theme-id="old-paper"] .wbt-badge-remote',
		);
		await expect(badge).toHaveText('Remote resources');
		await expect(badge).toHaveAttribute(
			'title',
			expect.stringContaining('fonts.googleapis.com'),
		);
		await expect(
			browser.$('.wbt-card[data-theme-id="aurora"] .wbt-badge-remote'),
		).not.toExist();

		await browser.$('.wbt-card[data-theme-id="old-paper"]').click();
		await expect(
			browser.$('tr[data-version="legacy-20200601"] .wbt-badge-remote'),
		).toExist();
		await clickInstall('legacy-20200601');
		await expect(topModal()).toHaveText(
			expect.stringContaining(
				'loads files from fonts.googleapis.com, images.unsplash.com',
			),
		);
		await confirmDialog('Install');
		await waitForManifestVersion('Old Paper', '0.0.0');
	});
});

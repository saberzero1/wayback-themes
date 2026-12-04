import { browser, expect } from '@wdio/globals';
import {
	activeTheme,
	screenshot,
	closeModals,
	openBrowser,
	readConfigFile,
	setPluginSettings,
	stubArchive,
	confirmDialog,
} from './helpers';

async function platform(): Promise<string> {
	return browser.executeObsidian(({ app }) =>
		(app as unknown as { isMobile: boolean }).isMobile
			? 'mobile'
			: 'desktop',
	);
}

async function cardIds(): Promise<string[]> {
	return browser.execute(() =>
		Array.from(
			document.querySelectorAll('.wbt-card'),
			(el) => el.getAttribute('data-theme-id') ?? '',
		),
	);
}

async function openTheme(id: string): Promise<void> {
	await browser.$(`.wbt-card[data-theme-id="${id}"]`).click();
	await browser.$(`.wbt-detail[data-theme-id="${id}"]`).waitForExist();
}

async function versionRows(): Promise<string[]> {
	return browser.execute(() =>
		Array.from(
			document.querySelectorAll('.wbt-versions tbody tr'),
			(el) => el.getAttribute('data-version') ?? '',
		),
	);
}

async function clickInstall(version: string): Promise<void> {
	await browser.$(`tr[data-version="${version}"] .wbt-install`).click();
}

async function installedManifest(): Promise<Record<string, unknown>> {
	await browser.waitUntil(
		async () =>
			(await readConfigFile('themes/Aurora/manifest.json')) !== null,
	);
	return JSON.parse(
		(await readConfigFile('themes/Aurora/manifest.json'))!,
	) as Record<string, unknown>;
}

describe('Theme browser', function () {
	before(async function () {
		await browser.reloadObsidian({ vault: 'test-vault' });
		await stubArchive();
	});

	afterEach(async function () {
		await closeModals();
	});

	it('lists supported themes and searches them', async function () {
		await openBrowser();
		// Future Glass only has a version for a newer Obsidian.
		expect(await cardIds()).toEqual([
			'aurora',
			'old-paper',
			'rose-pine',
			'sketchbook',
		]);
		await expect(
			browser.$('.wbt-card[data-theme-id="old-paper"]'),
		).toHaveText(expect.stringContaining('Removed'));

		// Screenshots are off in specs, so cards show a placeholder.
		await expect(
			browser.$(
				'.wbt-card[data-theme-id="aurora"] .wbt-screenshot-placeholder',
			),
		).toHaveText('A');

		await screenshot(`${await platform()}-list`);
		await browser.$('.wbt-search').setValue('rose');
		await browser.waitUntil(async () => (await cardIds()).length === 1);
		expect(await cardIds()).toEqual(['rose-pine']);
	});

	it('labels themes that were never listed and explains why', async function () {
		await openBrowser();
		const badge = browser.$(
			'.wbt-card[data-theme-id="sketchbook"] .wbt-badge-unlisted',
		);
		await expect(badge).toHaveText('Never listed');
		await expect(badge).toHaveAttribute(
			'title',
			expect.stringContaining('release scan reported errors'),
		);
		await openTheme('sketchbook');
		await expect(browser.$('.wbt-info')).toHaveText(
			expect.stringContaining(
				"Submitted to Obsidian's community themes but never listed: release scan reported errors.",
			),
		);
		const labels = await browser.execute(() =>
			Array.from(
				document.querySelectorAll('.wbt-info-label'),
				(el) => el.textContent,
			),
		);
		expect(labels).toContain('Submitted');
		expect(labels).not.toContain('Listed');
	});

	it('shows a theme with its supported versions', async function () {
		await openBrowser();
		await openTheme('aurora');
		expect(await versionRows()).toEqual([
			'2.0.0',
			'1.0.0',
			'legacy-20210101',
		]);
		// The archive's latest (what Obsidian installs) is marked, even when
		// a higher-numbered version exists.
		await expect(
			browser.$('tr[data-version="1.0.0"] .wbt-badge-current'),
		).toHaveText('Current');
		await expect(
			browser.$('tr[data-version="2.0.0"] .wbt-badge-current'),
		).not.toExist();
		await screenshot(`${await platform()}-detail`);
		await expect(browser.$('.wbt-note')).toHaveText(
			expect.stringContaining('1 version requires a newer version'),
		);

		await browser.$('.wbt-back').click();
		await browser.$('.wbt-grid').waitForExist();
	});

	it('installs a legacy version and switches to it', async function () {
		await openBrowser();
		await openTheme('aurora');
		await clickInstall('legacy-20210101');

		const manifest = await installedManifest();
		expect(manifest).toMatchObject({ name: 'Aurora', version: '0.0.0' });
		expect(await readConfigFile('themes/Aurora/theme.css')).toContain(
			"'aurora@legacy-20210101'",
		);

		await browser.$('.wbt-use').waitForClickable();
		await browser.$('.wbt-use').click();
		await browser.waitUntil(async () => (await activeTheme()) === 'Aurora');
		await expect(browser.$('.wbt-installed')).toHaveText(
			expect.stringContaining('installed and active'),
		);
		// The theme's CSS is applied to the app.
		await browser.waitUntil(async () =>
			browser.execute(() =>
				getComputedStyle(document.body)
					.getPropertyValue('--wbt-fixture')
					.includes('aurora@legacy-20210101'),
			),
		);
	});

	it('asks before replacing an installed version', async function () {
		await openBrowser();
		await openTheme('aurora');
		await clickInstall('2.0.0');
		await confirmDialog('Replace');
		await browser.waitUntil(
			async () => (await installedManifest()).version === '2.0.0',
		);
		expect(await readConfigFile('themes/Aurora/theme.css')).toContain(
			"'aurora@2.0.0'",
		);
		await expect(
			browser.$('tr[data-version="2.0.0"] .wbt-badge-installed'),
		).toExist();
	});

	it('offers unsupported versions when the setting is on', async function () {
		await setPluginSettings({ showUnsupported: true });
		await openBrowser();
		expect(await cardIds()).toContain('future-glass');

		await openTheme('aurora');
		expect((await versionRows())[0]).toBe('3.0.0');
		await clickInstall('3.0.0');
		await confirmDialog('Install anyway');
		await browser.waitUntil(
			async () => (await installedManifest()).version === '3.0.0',
		);

		const appVersion = await browser.executeObsidian(
			({ obsidian }) => obsidian.apiVersion,
		);
		expect((await installedManifest()).minAppVersion).toBe(appVersion);
		await setPluginSettings({ showUnsupported: false });
	});
});

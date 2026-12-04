import { browser, expect } from '@wdio/globals';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { readFixtureFiles } from '../helpers/fixture-archive';
import {
	closeModals,
	openBrowser,
	openBrowserAt,
	PLUGIN_ID,
	screenshot,
	setPluginSettings,
	stubArchive,
} from './helpers';

/**
 * Preview images are loaded by <img> elements, not the plugin's HTTP client,
 * so this spec serves the fixture archive over a local HTTP server and points
 * the client at it: `/mirror/master/` stands in for jsDelivr and
 * `/gh/master/` for GitHub. Paths in `failing` (e.g.
 * `/mirror/master/themes/aurora/previews/101.webp`) answer 404.
 */
const files = readFixtureFiles();
const failing = new Set<string>();
let server: Server;
let origin = '';

async function startServer(): Promise<void> {
	server = createServer((req, res) => {
		const path = decodeURIComponent((req.url ?? '').split('?')[0] ?? '');
		const file = files.get(path.replace(/^\/(mirror|gh)\/master\//, ''));
		if (!file || failing.has(path)) {
			res.writeHead(404).end();
			return;
		}
		const type = path.endsWith('.webp') ? 'image/webp' : 'image/png';
		// Uncached, so each test sees its own failures.
		res.writeHead(200, {
			'Content-Type': type,
			'Cache-Control': 'no-store',
		}).end(file);
	});
	await new Promise<void>((resolve) =>
		server.listen(0, '127.0.0.1', resolve),
	);
	origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

/** Points the plugin's archive client at the local server and shows images. */
async function serveImages(): Promise<void> {
	await stubArchive();
	await setPluginSettings({ showScreenshots: true });
	await browser.executeObsidian(
		({ app }, pluginId, origin) => {
			const client = (
				app as unknown as {
					plugins: {
						getPlugin(id: string): {
							client: { baseUrl: string; mirrorUrl: string };
						};
					};
				}
			).plugins.getPlugin(pluginId).client;
			// The stubbed HTTP client still serves the index for these URLs.
			client.baseUrl = `${origin}/gh/master/`;
			client.mirrorUrl = `${origin}/mirror/master/`;
		},
		PLUGIN_ID,
		origin,
	);
}

/** The image shown in an element once it has loaded, or the placeholder. */
async function loadedImage(selector: string): Promise<string> {
	let src = '';
	await browser.waitUntil(
		async () => {
			src = await browser.execute((selector) => {
				const frame = document.querySelector(selector);
				if (frame?.querySelector('.wbt-screenshot-placeholder')) {
					return 'placeholder';
				}
				const img = frame?.querySelector('img');
				return img?.complete && img.naturalWidth > 0
					? img.currentSrc.replace(/^https?:\/\/[^/]+/, '')
					: '';
			}, selector);
			return src !== '';
		},
		{ timeoutMsg: `No image loaded in ${selector}` },
	);
	return src;
}

async function isPhone(): Promise<boolean> {
	return browser.executeObsidian(({ obsidian }) => obsidian.Platform.isPhone);
}

describe('Preview images', function () {
	before(async function () {
		// The emulator can't reach the host's 127.0.0.1.
		if (browser.isAndroid) this.skip();
		await startServer();
		await browser.reloadObsidian({ vault: 'test-vault' });
	});

	beforeEach(async function () {
		failing.clear();
		await closeModals();
		await serveImages();
	});

	after(async function () {
		await closeModals();
		await stubArchive();
		await new Promise((resolve) => server?.close(resolve));
	});

	it('shows the desktop cover on cards', async function () {
		await openBrowser();
		expect(
			await loadedImage(
				'.wbt-card[data-theme-id="aurora"] .wbt-card-image',
			),
		).toBe('/mirror/master/themes/aurora/previews/101.webp');
		// No previews and no screenshot: a placeholder.
		expect(
			await loadedImage(
				'.wbt-card[data-theme-id="old-paper"] .wbt-card-image',
			),
		).toBe('placeholder');
	});

	it('pages through the previews for this device on the theme page', async function () {
		await openBrowserAt('aurora');
		const image = '.wbt-detail .wbt-detail-image';
		if (await isPhone()) {
			// The theme has one mobile preview: shown in portrait, no buttons.
			expect(await loadedImage(image)).toBe(
				'/mirror/master/themes/aurora/previews/201.webp',
			);
			await expect(browser.$(image)).toHaveElementClass('wbt-portrait');
			await expect(browser.$('.wbt-gallery-nav')).not.toExist();
			await screenshot('mobile-gallery');
			return;
		}
		expect(await loadedImage(image)).toBe(
			'/mirror/master/themes/aurora/previews/101.webp',
		);
		await expect(browser.$('.wbt-gallery-counter')).toHaveText('1 / 2');
		await browser.$('.wbt-gallery-next').click();
		expect(await loadedImage(image)).toBe(
			'/mirror/master/themes/aurora/previews/102.webp',
		);
		await expect(browser.$('.wbt-gallery-counter')).toHaveText('2 / 2');
		await browser.$('.wbt-gallery-next').click();
		expect(await loadedImage(image)).toBe(
			'/mirror/master/themes/aurora/previews/101.webp',
		);
		await browser.$('.wbt-gallery-prev').click();
		await expect(browser.$('.wbt-gallery-counter')).toHaveText('2 / 2');
		await screenshot('desktop-gallery');
	});

	it('falls back to GitHub, then to the screenshot', async function () {
		const cover = isPhone().then((phone) =>
			phone ? 'previews/201.webp' : 'previews/101.webp',
		);
		const path = `themes/aurora/${await cover}`;
		failing.add(`/mirror/master/${path}`);
		await openBrowserAt('aurora');
		const image = '.wbt-detail .wbt-detail-image';
		expect(await loadedImage(image)).toBe(`/gh/master/${path}`);

		failing.add(`/gh/master/${path}`);
		await openBrowserAt('aurora');
		expect(await loadedImage(image)).toBe(
			'/mirror/master/themes/aurora/screenshot.png',
		);
	});

	it('shows placeholders when screenshots are turned off', async function () {
		await setPluginSettings({ showScreenshots: false });
		await openBrowserAt('aurora');
		expect(await loadedImage('.wbt-detail .wbt-detail-image')).toBe(
			'placeholder',
		);
		await expect(browser.$('.wbt-gallery-nav')).not.toExist();
		// The placeholder keeps the landscape frame, even for phone previews.
		await expect(
			browser.$('.wbt-detail .wbt-detail-image'),
		).not.toHaveElementClass('wbt-portrait');
	});
});

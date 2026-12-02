import { browser } from '@wdio/globals';
import { readFixtureFiles } from '../helpers/fixture-archive';

export const PLUGIN_ID = 'wayback-themes';

interface StubState {
	files: Record<string, string>;
	/** Archive path → HTTP status to return instead (from every host). */
	failures: Record<string, number>;
	requests: string[];
}

type WaybackPlugin = {
	client: { http: (url: string) => Promise<unknown> };
	controller: {
		deps: { repository: { current: unknown }; data: { installed: object } };
		updateSettings(s: Record<string, unknown>): Promise<void>;
	};
	openBrowser(themeId?: string): void;
};

/**
 * Replaces the plugin's HTTP client with one that serves the fixture archive
 * (test/fixtures/archive) for both the GitHub and jsDelivr URLs, and forgets
 * any index already loaded. The stub's state lives on `window.__wbtStub`, so
 * specs can inject failures and inspect requests. Screenshots are loaded by
 * <img> elements rather than the client, so they're turned off: specs never
 * touch the network.
 */
export async function stubArchive(): Promise<void> {
	await setPluginSettings({ showScreenshots: false });
	const files: Record<string, string> = {};
	for (const [path, bytes] of readFixtureFiles()) {
		files[path] = Buffer.from(bytes).toString('base64');
	}
	await browser.executeObsidian(
		({ app }, pluginId, files) => {
			const stub: StubState = { files, failures: {}, requests: [] };
			(window as unknown as { __wbtStub: StubState }).__wbtStub = stub;
			const plugin = (
				app as unknown as {
					plugins: { getPlugin(id: string): unknown };
				}
			).plugins.getPlugin(pluginId) as WaybackPlugin;
			plugin.client.http = async (url: string) => {
				stub.requests.push(url);
				const path = decodeURIComponent(
					url.replace(/^.*?[/@]master\//, ''),
				);
				const failure = stub.failures[path];
				if (failure !== undefined) {
					return { status: failure, arrayBuffer: new ArrayBuffer(0) };
				}
				const data = stub.files[path];
				if (data === undefined) {
					return { status: 404, arrayBuffer: new ArrayBuffer(0) };
				}
				const bytes = Uint8Array.from(atob(data), (c) =>
					c.charCodeAt(0),
				);
				return { status: 200, arrayBuffer: bytes.buffer };
			};
			plugin.controller.deps.repository.current = null;
		},
		PLUGIN_ID,
		files,
	);
}

/** Makes the stubbed archive answer these paths with an HTTP status. */
export async function setStubFailures(
	failures: Record<string, number>,
): Promise<void> {
	await browser.execute((failures) => {
		(window as unknown as { __wbtStub: StubState }).__wbtStub.failures =
			failures;
	}, failures);
}

/** URLs requested from the stubbed archive since the last call. */
export async function takeStubRequests(): Promise<string[]> {
	return browser.execute(() => {
		const stub = (window as unknown as { __wbtStub: StubState }).__wbtStub;
		return stub.requests.splice(0);
	});
}

/**
 * Removes every installed theme, switches back to the default theme, and
 * forgets what the plugin installed, so each test starts clean.
 */
export async function resetThemes(): Promise<void> {
	await browser.executeObsidian(async ({ app }, pluginId) => {
		const css = (
			app as unknown as {
				customCss: {
					setTheme(n: string): void;
					readThemes(r?: boolean): Promise<void>;
				};
			}
		).customCss;
		css.setTheme('');
		const dir = `${app.vault.configDir}/themes`;
		if (await app.vault.adapter.exists(dir))
			await app.vault.adapter.rmdir(dir, true);
		await css.readThemes(true);
		const plugin = (
			app as unknown as { plugins: { getPlugin(id: string): unknown } }
		).plugins.getPlugin(pluginId) as WaybackPlugin;
		plugin.controller.deps.data.installed = {};
	}, PLUGIN_ID);
}

/** Writes a theme the way Obsidian's own browser would, without the plugin. */
export async function installThemeManually(
	folder: string,
	version: string,
): Promise<void> {
	await browser.executeObsidian(
		async ({ app }, folder, version) => {
			const dir = `${app.vault.configDir}/themes/${folder}`;
			const adapter = app.vault.adapter;
			if (!(await adapter.exists(`${app.vault.configDir}/themes`))) {
				await adapter.mkdir(`${app.vault.configDir}/themes`);
			}
			await adapter.mkdir(dir);
			await adapter.write(
				`${dir}/theme.css`,
				`body { --wbt-fixture: 'manual@${version}'; }`,
			);
			await adapter.write(
				`${dir}/manifest.json`,
				JSON.stringify({ name: folder, version }),
			);
			await (
				app as unknown as {
					customCss: { readThemes(r?: boolean): Promise<void> };
				}
			).customCss.readThemes(true);
		},
		folder,
		version,
	);
}

/** Lists the folders in `.obsidian/themes`. */
export async function themeFolders(): Promise<string[]> {
	return browser.executeObsidian(async ({ app }) => {
		const dir = `${app.vault.configDir}/themes`;
		if (!(await app.vault.adapter.exists(dir))) return [];
		const { folders } = await app.vault.adapter.list(dir);
		return folders.map((f) => f.slice(dir.length + 1)).sort();
	});
}

/** Opens the browser, optionally straight to a theme's page. */
export async function openBrowserAt(themeId?: string): Promise<void> {
	await closeModals();
	await browser.executeObsidian(
		({ app }, pluginId, themeId) => {
			const plugin = (
				app as unknown as {
					plugins: { getPlugin(id: string): unknown };
				}
			).plugins.getPlugin(pluginId) as WaybackPlugin;
			plugin.openBrowser(themeId ?? undefined);
		},
		PLUGIN_ID,
		themeId ?? null,
	);
	await browser.$('.wbt-modal').waitForExist();
	await waitForModalSettled('.wbt-modal');
}

/** Visible notice texts. */
export async function notices(): Promise<string[]> {
	return browser.execute(() =>
		Array.from(
			document.querySelectorAll('.notice'),
			(n) => n.textContent ?? '',
		),
	);
}

/** Saves a screenshot when SCREENSHOT_DIR is set (for reviewing layouts by eye). */
export async function screenshot(name: string): Promise<void> {
	const dir = process.env.SCREENSHOT_DIR;
	if (!dir) return;
	await browser.pause(500); // let modal animations finish
	await browser.saveScreenshot(`${dir}/${name}.png`);
}

/** Reads a file from the vault's config folder (`.obsidian/...`). */
export async function readConfigFile(path: string): Promise<string | null> {
	return browser.executeObsidian(async ({ app }, path) => {
		const full = `${app.vault.configDir}/${path}`;
		return (await app.vault.adapter.exists(full))
			? app.vault.adapter.read(full)
			: null;
	}, path);
}

export async function setPluginSettings(
	settings: Record<string, unknown>,
): Promise<void> {
	await browser.executeObsidian(
		async ({ app }, pluginId, settings) => {
			const plugin = (
				app as unknown as {
					plugins: { getPlugin(id: string): unknown };
				}
			).plugins.getPlugin(pluginId) as {
				controller: {
					updateSettings(s: Record<string, unknown>): Promise<void>;
				};
			};
			await plugin.controller.updateSettings(settings);
		},
		PLUGIN_ID,
		settings,
	);
}

export async function activeTheme(): Promise<string> {
	return browser.executeObsidian(
		({ app }) =>
			(app as unknown as { customCss: { theme: string } }).customCss
				.theme,
	);
}

/**
 * Waits until the topmost modal (or the one matching `selector`) stops
 * moving. On phones modals slide up as sheets, and a click during the
 * animation can land on the wrong element.
 */
export async function waitForModalSettled(selector?: string): Promise<void> {
	let last = '';
	await browser.waitUntil(
		async () => {
			const rect = await browser.execute((selector) => {
				const modals = document.querySelectorAll(selector ?? '.modal');
				const r = modals[modals.length - 1]?.getBoundingClientRect();
				return r
					? `${Math.round(r.top)},${Math.round(r.left)},${Math.round(r.height)}`
					: '';
			}, selector ?? null);
			const settled = rect !== '' && rect === last;
			last = rect;
			return settled;
		},
		{ interval: 150 },
	);
}

/** Selects a button in the topmost dialog, once it has finished opening. */
export async function confirmDialog(buttonText: string): Promise<void> {
	const button = browser.$(
		`(//div[contains(@class,"modal-container")])[last()]//button[normalize-space()="${buttonText}"]`,
	);
	await button.waitForExist();
	await waitForModalSettled();
	await button.waitForClickable();
	await button.click();
}

export async function openBrowser(): Promise<void> {
	await closeModals();
	await browser.executeObsidianCommand(`${PLUGIN_ID}:open-theme-browser`);
	await browser.$('.wbt-modal .wbt-grid').waitForExist();
	await waitForModalSettled('.wbt-modal');
}

/**
 * Closes every open modal (Escape works across Obsidian versions; the close
 * button's class does not) and waits until their close animations are done.
 */
export async function closeModals(): Promise<void> {
	const open = () =>
		browser.execute(
			() => document.querySelectorAll('.modal-container').length,
		);
	for (let i = 0; i < 5 && (await open()) > 0; i++) {
		await browser.keys('Escape');
		await browser.pause(100);
	}
	await browser.waitUntil(async () => (await open()) === 0);
}

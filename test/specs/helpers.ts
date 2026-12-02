import { browser } from '@wdio/globals';
import { readFixtureFiles } from '../helpers/fixture-archive';

export const PLUGIN_ID = 'wayback-themes';

/**
 * Replaces the plugin's HTTP client with one that serves the fixture archive
 * (test/fixtures/archive), and forgets any index already loaded. Screenshots
 * are loaded by <img> elements rather than the client, so they're turned off:
 * specs never touch the network.
 */
export async function stubArchive(): Promise<void> {
	await setPluginSettings({ showScreenshots: false });
	const files: Record<string, string> = {};
	for (const [path, bytes] of readFixtureFiles()) {
		files[path] = Buffer.from(bytes).toString('base64');
	}
	await browser.executeObsidian(
		({ app }, pluginId, files) => {
			type Stubbable = {
				client: { http: (url: string) => Promise<unknown> };
				controller: { deps: { repository: { current: unknown } } };
			};
			const plugin = (
				app as unknown as {
					plugins: { getPlugin(id: string): unknown };
				}
			).plugins.getPlugin(pluginId) as Stubbable;
			plugin.client.http = async (url: string) => {
				const path = decodeURIComponent(
					url.replace(/^.*?\/master\//, ''),
				);
				const data = files[path];
				if (data === undefined)
					return { status: 404, arrayBuffer: new ArrayBuffer(0) };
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

export async function openBrowser(): Promise<void> {
	await closeModals();
	await browser.executeObsidianCommand(`${PLUGIN_ID}:open-theme-browser`);
	await browser.$('.wbt-modal .wbt-grid').waitForExist();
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

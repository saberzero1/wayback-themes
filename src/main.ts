import { apiVersion, normalizePath, Plugin, requestUrl } from 'obsidian';
import { IndexRepository, type IndexStore } from './archive/cache';
import { ArchiveClient, type HttpGet } from './archive/client';
import { registerCommands } from './commands';
import { ThemeController } from './controller';
import { normalizeData } from './settings';
import { ThemeInstaller } from './themes/installer';
import { createThemeHost } from './themes/theme-host';
import { ThemeBrowserModal } from './ui/browser-modal';
import { WaybackSettingTab } from './ui/settings-tab';

const requestUrlGet: HttpGet = async (url) => {
	const response = await requestUrl({ url, throw: false });
	return { status: response.status, arrayBuffer: response.arrayBuffer };
};

export default class WaybackThemesPlugin extends Plugin {
	controller!: ThemeController;
	client!: ArchiveClient;

	async onload(): Promise<void> {
		const data = normalizeData(await this.loadData());
		const adapter = this.app.vault.adapter;
		const cachePath = normalizePath(
			`${this.manifest.dir ?? ''}/archive-index.json`,
		);
		const store: IndexStore = {
			read: async () =>
				(await adapter.exists(cachePath))
					? adapter.read(cachePath)
					: null,
			write: (text) => adapter.write(cachePath, text),
		};
		const host = createThemeHost(this.app);
		this.client = new ArchiveClient(requestUrlGet);
		this.controller = new ThemeController({
			client: this.client,
			repository: new IndexRepository(this.client, store),
			installer: new ThemeInstaller(
				adapter,
				host,
				this.client,
				apiVersion,
			),
			host,
			appVersion: apiVersion,
			data,
			save: (d) => this.saveData(d),
		});

		this.addSettingTab(
			new WaybackSettingTab(this.app, this, this.controller, () =>
				this.openBrowser(),
			),
		);
		registerCommands(this);
		this.addRibbonIcon('history', 'Open Wayback Themes', () =>
			this.openBrowser(),
		);
	}

	openBrowser(themeId?: string): void {
		new ThemeBrowserModal(this.app, this.controller, {
			themeId,
			openSettings: () => this.openSettings(),
		}).open();
	}

	private openSettings(): void {
		const setting = (
			this.app as unknown as {
				setting?: { open(): void; openTabById(id: string): void };
			}
		).setting;
		setting?.open();
		setting?.openTabById(this.manifest.id);
	}
}

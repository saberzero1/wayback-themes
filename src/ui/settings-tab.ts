import { type App, type Plugin, PluginSettingTab, Setting } from 'obsidian';
import { ARCHIVE_REPO_URL } from '../archive/client';
import type { ThemeController } from '../controller';
import { CACHE_HOURS_MAX, CACHE_HOURS_MIN, clampCacheHours } from '../settings';
import { formatDate } from './format';

// The declarative settings API (getSettingDefinitions) needs Obsidian 1.13;
// minAppVersion is older, so this tab still builds its UI in display(). The
// two lint warnings this causes are expected.
export class WaybackSettingTab extends PluginSettingTab {
	constructor(
		app: App,
		plugin: Plugin,
		private readonly controller: ThemeController,
		private readonly openBrowser: () => void,
	) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		const settings = this.controller.settings;
		containerEl.empty();

		new Setting(containerEl)
			.setName('Theme browser')
			.setDesc('Browse every archived version of every community theme.')
			.addButton((button) =>
				button
					.setButtonText('Open')
					.setCta()
					.onClick(() => this.openBrowser()),
			);

		new Setting(containerEl)
			.setName('Show unsupported versions')
			.setDesc(
				'Also offer versions whose manifest requires a newer version of Obsidian than this one. Theme requirements are often stricter than needed, but such versions may not display correctly. Their requirement is lowered to your Obsidian version when installed.',
			)
			.addToggle((toggle) =>
				toggle.setValue(settings.showUnsupported).onChange((value) =>
					this.controller.updateSettings({
						showUnsupported: value,
					}),
				),
			);

		new Setting(containerEl)
			.setName('Show screenshots')
			.setDesc(
				'Load theme screenshots from the archive. Turn off to save data.',
			)
			.addToggle((toggle) =>
				toggle.setValue(settings.showScreenshots).onChange((value) =>
					this.controller.updateSettings({
						showScreenshots: value,
					}),
				),
			);

		new Setting(containerEl)
			.setName('Confirm before replacing')
			.setDesc(
				'Ask before replacing an installed theme with another version.',
			)
			.addToggle((toggle) =>
				toggle.setValue(settings.confirmReplace).onChange((value) =>
					this.controller.updateSettings({
						confirmReplace: value,
					}),
				),
			);

		new Setting(containerEl).setName('Archive').setHeading();

		const cached = this.controller.cachedIndex();
		const indexSetting = new Setting(containerEl)
			.setName('Refresh interval')
			.setDesc(
				`Hours before the list of archived themes is downloaded again (${CACHE_HOURS_MIN} to ${CACHE_HOURS_MAX}).`,
			)
			.addText((text) => {
				text.inputEl.type = 'number';
				text.inputEl.min = String(CACHE_HOURS_MIN);
				text.inputEl.max = String(CACHE_HOURS_MAX);
				text.setValue(String(settings.cacheHours)).onChange((value) =>
					this.controller.updateSettings({
						cacheHours: clampCacheHours(Number(value)),
					}),
				);
			});
		indexSetting.addExtraButton((button) =>
			button
				.setIcon('refresh-cw')
				.setTooltip('Refresh now')
				.onClick(async () => {
					button.setDisabled(true);
					try {
						await this.controller.loadIndex(true);
					} finally {
						this.display();
					}
				}),
		);

		const source = new Setting(containerEl).setName('Source');
		source.descEl.appendText('Themes are downloaded from the ');
		source.descEl.createEl('a', {
			text: 'Obsidian theme archive',
			href: ARCHIVE_REPO_URL,
		});
		source.descEl.appendText(
			cached
				? ` on GitHub. The list was last downloaded on ${formatDate(new Date(cached.fetchedAt).toISOString())}.`
				: ' on GitHub.',
		);
	}
}

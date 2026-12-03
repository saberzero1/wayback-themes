import {
	type App,
	type Plugin,
	PluginSettingTab,
	Setting,
	type SettingDefinitionItem,
} from 'obsidian';
import { ARCHIVE_REPO_URL } from '../archive/client';
import type { ThemeController } from '../controller';
import {
	CACHE_HOURS_MAX,
	CACHE_HOURS_MIN,
	clampCacheHours,
	type WaybackSettings,
} from '../settings';
import { formatDate } from './format';

type ToggleKey = 'showUnsupported' | 'showScreenshots' | 'confirmReplace';

/** The toggles, shared by the declarative and the imperative tab. */
const TOGGLES: { key: ToggleKey; name: string; desc: string }[] = [
	{
		key: 'showUnsupported',
		name: 'Show unsupported versions',
		desc: 'Also offer versions whose manifest requires a newer version of Obsidian than this one. Theme requirements are often stricter than needed, but such versions may not display correctly. Their requirement is lowered to your Obsidian version when installed.',
	},
	{
		key: 'showScreenshots',
		name: 'Show screenshots',
		desc: 'Load theme preview images from the archive. Turn off to save data.',
	},
	{
		key: 'confirmReplace',
		name: 'Confirm before replacing',
		desc: 'Ask before replacing an installed theme with another version.',
	},
];

const BROWSER = {
	name: 'Theme browser',
	desc: 'Browse every archived version of every community theme.',
};
const REFRESH = {
	name: 'Refresh interval',
	desc: `Hours before the list of archived themes is downloaded again (${CACHE_HOURS_MIN} to ${CACHE_HOURS_MAX}).`,
};

/**
 * The settings tab. Obsidian 1.13+ renders it from getSettingDefinitions()
 * (which also makes it searchable); older versions call display(). Both are
 * built from the same pieces above and below.
 */
export class WaybackSettingTab extends PluginSettingTab {
	constructor(
		app: App,
		plugin: Plugin,
		private readonly controller: ThemeController,
		private readonly openBrowser: () => void,
	) {
		super(app, plugin);
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
			{ ...BROWSER, render: (setting) => this.browserButton(setting) },
			...TOGGLES.map(({ key, name, desc }) => ({
				name,
				desc,
				control: { type: 'toggle' as const, key },
			})),
			{
				type: 'group',
				heading: 'Archive',
				items: [
					{
						...REFRESH,
						control: {
							type: 'number',
							key: 'cacheHours',
							min: CACHE_HOURS_MIN,
							max: CACHE_HOURS_MAX,
							step: 1,
						},
					},
					{
						name: 'Source',
						render: (setting) => this.sourceInfo(setting),
					},
				],
			},
		];
	}

	getControlValue(key: string): unknown {
		return this.controller.settings[key as keyof WaybackSettings];
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		if (key === 'cacheHours') {
			await this.controller.updateSettings({
				cacheHours: clampCacheHours(Number(value)),
			});
		} else if (TOGGLES.some((t) => t.key === key)) {
			await this.controller.updateSettings({ [key]: value === true });
		}
	}

	/** The pre-1.13 fallback; not called when getSettingDefinitions() is used. */
	display(): void {
		const { containerEl } = this;
		const settings = this.controller.settings;
		containerEl.empty();

		this.browserButton(
			new Setting(containerEl)
				.setName(BROWSER.name)
				.setDesc(BROWSER.desc),
		);
		for (const { key, name, desc } of TOGGLES) {
			new Setting(containerEl)
				.setName(name)
				.setDesc(desc)
				.addToggle((toggle) =>
					toggle
						.setValue(settings[key])
						.onChange((value) => this.setControlValue(key, value)),
				);
		}

		new Setting(containerEl).setName('Archive').setHeading();
		new Setting(containerEl)
			.setName(REFRESH.name)
			.setDesc(REFRESH.desc)
			.addText((text) => {
				text.inputEl.type = 'number';
				text.inputEl.min = String(CACHE_HOURS_MIN);
				text.inputEl.max = String(CACHE_HOURS_MAX);
				text.setValue(String(settings.cacheHours)).onChange((value) =>
					this.setControlValue('cacheHours', value),
				);
			});
		this.sourceInfo(new Setting(containerEl).setName('Source'));
	}

	private browserButton(setting: Setting): void {
		setting.addButton((button) =>
			button
				.setButtonText('Open')
				.setCta()
				.onClick(() => this.openBrowser()),
		);
	}

	/** Where themes come from, when the list was downloaded, and a refresh button. */
	private sourceInfo(setting: Setting): void {
		const describe = () => {
			setting.descEl.empty();
			setting.descEl.appendText('Themes are downloaded from the ');
			setting.descEl.createEl('a', {
				text: 'Obsidian theme archive',
				href: ARCHIVE_REPO_URL,
			});
			const cached = this.controller.cachedIndex();
			setting.descEl.appendText(
				cached
					? ` on GitHub. The list was last downloaded on ${formatDate(new Date(cached.fetchedAt).toISOString())}.`
					: ' on GitHub.',
			);
		};
		describe();
		setting.addExtraButton((button) =>
			button
				.setIcon('refresh-cw')
				.setTooltip('Refresh the list now')
				.onClick(async () => {
					button.setDisabled(true);
					try {
						await this.controller.loadIndex(true);
					} catch {
						// The description keeps showing the last successful download.
					} finally {
						button.setDisabled(false);
						describe();
					}
				}),
		);
	}
}

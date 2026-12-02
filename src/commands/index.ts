import { Notice } from 'obsidian';
import type WaybackThemesPlugin from '../main';

export function registerCommands(plugin: WaybackThemesPlugin): void {
	plugin.addCommand({
		id: 'open-theme-browser',
		name: 'Open theme browser',
		callback: () => plugin.openBrowser(),
	});

	plugin.addCommand({
		id: 'refresh-archive-index',
		name: 'Refresh archive index',
		callback: async () => {
			try {
				const { index } = await plugin.controller.loadIndex(true);
				new Notice(
					`Theme archive refreshed: ${index.themes.length} themes.`,
				);
			} catch (error) {
				new Notice(
					`Couldn't refresh the theme archive: ${error instanceof Error ? error.message : String(error)}`,
				);
			}
		},
	});
}

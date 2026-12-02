import type { ArchiveTheme } from '../archive/types';
import type { ThemeController } from '../controller';

/** The theme's screenshot, or a placeholder when there is none or it fails to load. */
export function renderScreenshot(
	parent: HTMLElement,
	theme: ArchiveTheme,
	controller: ThemeController,
	cls: string,
): void {
	const frame = parent.createDiv({ cls });
	const placeholder = () => {
		frame.empty();
		frame.createDiv({
			cls: 'wbt-screenshot-placeholder',
			text: theme.name.slice(0, 1).toUpperCase(),
		});
	};
	const url = controller.settings.showScreenshots
		? controller.client.screenshotUrl(theme)
		: null;
	if (!url) {
		placeholder();
		return;
	}
	const img = frame.createEl('img', {
		attr: {
			alt: theme.name,
			loading: 'lazy',
			decoding: 'async',
			referrerpolicy: 'no-referrer',
		},
	});
	img.addEventListener('error', placeholder, { once: true });
	img.src = url;
}

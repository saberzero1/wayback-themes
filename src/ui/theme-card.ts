import type { ArchiveTheme } from '../archive/types';
import type { ThemeController } from '../controller';
import { renderBadges, themeBadges } from './format';
import { renderScreenshot } from './screenshot';

/** One theme in the browser grid. */
export function renderThemeCard(
	parent: HTMLElement,
	theme: ArchiveTheme,
	controller: ThemeController,
	onSelect: (theme: ArchiveTheme) => void,
): HTMLElement {
	const card = parent.createDiv({
		cls: 'wbt-card',
		attr: {
			tabindex: '0',
			role: 'button',
			'aria-label': theme.name,
			'data-theme-id': theme.id,
		},
	});
	renderScreenshot(card, theme, controller, 'wbt-card-image');
	const body = card.createDiv({ cls: 'wbt-card-body' });
	body.createDiv({ cls: 'wbt-card-title', text: theme.name });
	body.createDiv({ cls: 'wbt-card-author', text: `By ${theme.author}` });
	const count = theme.versions.length;
	body.createDiv({
		cls: 'wbt-card-meta',
		text: `${count} archived ${count === 1 ? 'version' : 'versions'}`,
	});
	renderBadges(
		body,
		themeBadges(
			theme,
			controller.stateOf(theme),
			controller.versionsOf(theme)[0],
		),
	);

	card.addEventListener('click', () => onSelect(theme));
	card.addEventListener('keydown', (event) => {
		if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			onSelect(theme);
		}
	});
	return card;
}

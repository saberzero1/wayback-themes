import { ButtonComponent, Platform } from 'obsidian';
import type { ArchiveTheme, PreviewForm } from '../archive/types';
import type { ThemeController } from '../controller';

/** Phones show the mobile previews when a theme has them; tablets and desktops the desktop ones. */
function previewForm(): PreviewForm {
	return Platform.isPhone ? 'mobile' : 'desktop';
}

function placeholder(frame: HTMLElement, theme: ArchiveTheme): void {
	frame.empty();
	frame.createDiv({
		cls: 'wbt-screenshot-placeholder',
		text: theme.name.slice(0, 1).toUpperCase(),
	});
}

/**
 * Shows the first of `urls` that loads in `frame`, trying the next one when
 * an image fails, and the placeholder when none loads.
 */
function showImage(
	frame: HTMLElement,
	theme: ArchiveTheme,
	urls: string[],
): void {
	frame.empty();
	const img = frame.createEl('img', {
		attr: {
			alt: theme.name,
			loading: 'lazy',
			decoding: 'async',
			referrerpolicy: 'no-referrer',
		},
	});
	const remaining = [...urls];
	const next = () => {
		const url = remaining.shift();
		if (url === undefined) placeholder(frame, theme);
		else img.src = url;
	};
	img.addEventListener('error', next);
	next();
}

function imagesOf(
	theme: ArchiveTheme,
	controller: ThemeController,
	form: PreviewForm,
): string[][] {
	return controller.settings.showScreenshots
		? controller.client.previewImages(theme, form)
		: [];
}

/**
 * The theme's cover image for a card: the first desktop preview, falling back
 * to the screenshot, or a placeholder. Cards keep the landscape cover on
 * phones too, so the list stays compact.
 */
export function renderCover(
	parent: HTMLElement,
	theme: ArchiveTheme,
	controller: ThemeController,
	cls: string,
): void {
	const frame = parent.createDiv({ cls });
	const [cover] = imagesOf(theme, controller, 'desktop');
	if (cover) showImage(frame, theme, cover);
	else placeholder(frame, theme);
}

/**
 * Every preview of the theme for this kind of device, one at a time with
 * previous and next buttons, or the screenshot when there are no previews.
 */
export function renderGallery(
	parent: HTMLElement,
	theme: ArchiveTheme,
	controller: ThemeController,
): void {
	const form = previewForm();
	const images = imagesOf(theme, controller, form);
	const portrait =
		images.length > 0 &&
		form === 'mobile' &&
		theme.previews.mobile.length > 0;
	const gallery = parent.createDiv({ cls: 'wbt-gallery' });
	const frame = gallery.createDiv({
		cls: portrait ? 'wbt-detail-image wbt-portrait' : 'wbt-detail-image',
	});
	const first = images[0];
	if (!first) {
		placeholder(frame, theme);
		return;
	}
	showImage(frame, theme, first);
	if (images.length < 2) return;

	let current = 0;
	const nav = gallery.createDiv({ cls: 'wbt-gallery-nav' });
	const step = (delta: number) => {
		current = (current + delta + images.length) % images.length;
		showImage(frame, theme, images[current] ?? []);
		counter.setText(`${current + 1} / ${images.length}`);
	};
	new ButtonComponent(nav)
		.setIcon('chevron-left')
		.setTooltip('Previous image')
		.setClass('wbt-gallery-prev')
		.onClick(() => step(-1));
	const counter = nav.createSpan({
		cls: 'wbt-gallery-counter',
		text: `1 / ${images.length}`,
	});
	new ButtonComponent(nav)
		.setIcon('chevron-right')
		.setTooltip('Next image')
		.setClass('wbt-gallery-next')
		.onClick(() => step(1));
}

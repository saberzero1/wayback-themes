import { browser, expect } from '@wdio/globals';
import {
	closeModals,
	installThemeManually,
	openBrowser,
	openBrowserAt,
	resetThemes,
	screenshot,
	setPluginSettings,
	stubArchive,
} from '../helpers';

/** Checks that nothing in the modal is wider than the screen. */
async function horizontalOverflow(): Promise<string[]> {
	return browser.execute(() => {
		const width = document.documentElement.clientWidth;
		const offenders: string[] = [];
		document.querySelectorAll<HTMLElement>('.wbt-modal *').forEach((el) => {
			const rect = el.getBoundingClientRect();
			if (rect.width > 0 && (rect.right > width + 1 || rect.left < -1)) {
				offenders.push(
					`${el.tagName.toLowerCase()}.${el.className} (${Math.round(rect.left)}–${Math.round(rect.right)} of ${width})`,
				);
			}
		});
		const content = document.querySelector('.wbt-modal .modal-content');
		if (content && content.scrollWidth > content.clientWidth + 1) {
			offenders.push(
				`.modal-content scrolls sideways (${content.scrollWidth} > ${content.clientWidth})`,
			);
		}
		return offenders.slice(0, 5);
	});
}

describe('Mobile layout', function () {
	before(async function () {
		await browser.reloadObsidian({ vault: 'test-vault' });
		const mobile = await browser.executeObsidian(
			({ app }) => (app as unknown as { isMobile: boolean }).isMobile,
		);
		if (!mobile) this.skip();
		await stubArchive();
		await resetThemes();
		await setPluginSettings({ showUnsupported: false });
	});

	after(async function () {
		await closeModals();
	});

	it('shows the browser full screen, without sideways scrolling', async function () {
		await openBrowser();
		const size = await browser.execute(() => {
			const modal = document
				.querySelector('.wbt-modal')!
				.getBoundingClientRect();
			return {
				modal: modal.width,
				screen: document.documentElement.clientWidth,
			};
		});
		expect(size.modal).toBeGreaterThanOrEqual(size.screen - 1);
		expect(await horizontalOverflow()).toEqual([]);
		await screenshot('mobile-list');
	});

	it('fits the cards in one column at phone width', async function () {
		await openBrowser();
		const columns = await browser.execute(
			() =>
				new Set(
					Array.from(
						document.querySelectorAll<HTMLElement>('.wbt-card'),
						(c) => Math.round(c.getBoundingClientRect().left),
					),
				).size,
		);
		expect(columns).toBe(1);
	});

	it('keeps the toolbar reachable while scrolling', async function () {
		await openBrowser();
		await browser.execute(() => {
			document.querySelector('.wbt-modal .modal-content')!.scrollTop =
				10_000;
		});
		const visible = await browser.execute(() => {
			const toolbar = document
				.querySelector('.wbt-toolbar')!
				.getBoundingClientRect();
			const content = document
				.querySelector('.wbt-modal .modal-content')!
				.getBoundingClientRect();
			return (
				toolbar.top >= content.top - 1 &&
				toolbar.bottom <= content.bottom
			);
		});
		expect(visible).toBe(true);
	});

	it('stacks the theme page and fits the version table', async function () {
		await installThemeManually('Northern Lights', '1.0.0');
		await openBrowserAt('aurora');
		const layout = await browser.execute(() => {
			const image = document
				.querySelector('.wbt-detail-image')!
				.getBoundingClientRect();
			const info = document
				.querySelector('.wbt-info')!
				.getBoundingClientRect();
			const table = document.querySelector(
				'.wbt-versions',
			) as HTMLElement;
			return {
				stacked: info.top >= image.bottom - 1,
				tableFits:
					table.scrollWidth <= table.parentElement!.clientWidth + 1,
			};
		});
		expect(layout).toEqual({ stacked: true, tableFits: true });
		expect(await horizontalOverflow()).toEqual([]);
		await screenshot('mobile-detail');
	});

	it('installs from the theme page', async function () {
		await openBrowserAt('rose-pine');
		await browser.$('tr[data-version="1.0.0"] .wbt-install').click();
		await browser.$('.wbt-use').waitForExist();
		await browser.$('.wbt-use').click();
		await expect(browser.$('.wbt-installed')).toHaveText(
			expect.stringContaining('installed and active'),
		);
		await screenshot('mobile-installed');
	});
});

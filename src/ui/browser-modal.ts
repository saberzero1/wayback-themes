import {
	type App,
	debounce,
	DropdownComponent,
	ExtraButtonComponent,
	Modal,
	Notice,
	SearchComponent,
} from 'obsidian';
import {
	DEFAULT_QUERY,
	filterThemes,
	type ModeFilter,
	type SortOrder,
	type StatusFilter,
	type ThemeQuery,
} from '../archive/filter';
import type {
	ArchiveIndex,
	ArchiveTheme,
	ArchiveVersion,
} from '../archive/types';
import type { ThemeController } from '../controller';
import { confirm } from './confirm-modal';
import { formatDate } from './format';
import { renderThemeCard } from './theme-card';
import { renderThemeDetail } from './theme-detail';

/** Cards rendered per batch; more are added as the user scrolls. */
const PAGE_SIZE = 48;

export interface BrowserOptions {
	/** Open straight to this theme's page. */
	themeId?: string;
	openSettings: () => void;
}

/** The theme browser: a searchable grid of archived themes, and a page per theme. */
export class ThemeBrowserModal extends Modal {
	private index: ArchiveIndex | null = null;
	private query: ThemeQuery = { ...DEFAULT_QUERY };
	private selected: ArchiveTheme | null = null;
	private observer: IntersectionObserver | null = null;
	private listScroll = 0;
	private closed = false;

	constructor(
		app: App,
		private readonly controller: ThemeController,
		private readonly options: BrowserOptions,
	) {
		super(app);
	}

	onOpen(): void {
		this.modalEl.addClass('wbt-modal');
		this.titleEl.setText('Wayback Themes');
		void this.load(false);
	}

	onClose(): void {
		this.closed = true;
		this.observer?.disconnect();
		this.contentEl.empty();
	}

	private async load(force: boolean): Promise<void> {
		this.contentEl.empty();
		this.contentEl.createDiv({
			cls: 'wbt-loading',
			text: 'Loading the theme archive…',
		});
		try {
			const result = await this.controller.loadIndex(force);
			this.index = result.index;
			if (result.refreshError) {
				new Notice(
					`Couldn't refresh the theme archive, showing the copy from ${formatDate(new Date(result.fetchedAt).toISOString())}. ${result.refreshError.message}`,
				);
			}
		} catch (error) {
			if (!this.closed) this.renderError(error);
			return;
		}
		if (this.closed) return;
		const initial = this.options.themeId
			? this.index.byId.get(this.options.themeId)
			: undefined;
		this.options.themeId = undefined;
		if (initial) this.showDetail(initial);
		else this.renderList();
	}

	private renderError(error: unknown): void {
		this.contentEl.empty();
		const box = this.contentEl.createDiv({ cls: 'wbt-error' });
		box.createEl('p', { text: "Couldn't load the theme archive." });
		box.createEl('p', {
			cls: 'wbt-muted',
			text: error instanceof Error ? error.message : String(error),
		});
		box.createEl('button', {
			text: 'Try again',
			cls: 'mod-cta',
		}).addEventListener('click', () => void this.load(true));
	}

	private renderList(): void {
		const index = this.index;
		if (!index) return;
		this.selected = null;
		this.observer?.disconnect();
		this.contentEl.empty();
		const view = this.contentEl.createDiv({ cls: 'wbt-list' });

		const toolbar = view.createDiv({ cls: 'wbt-toolbar' });
		const search = new SearchComponent(toolbar)
			.setPlaceholder('Search themes, authors and repositories…')
			.setValue(this.query.search);
		search.inputEl.addClass('wbt-search');

		const filters = toolbar.createDiv({ cls: 'wbt-filters' });
		const dropdown = <T extends string>(
			options: Record<T, string>,
			value: T,
			label: string,
			onChange: (value: T) => void,
		) => {
			const component = new DropdownComponent(filters)
				.addOptions(options)
				.setValue(value)
				.onChange((v) => onChange(v as T));
			component.selectEl.setAttr('aria-label', label);
			component.selectEl.addClass('wbt-filter');
			return component;
		};
		dropdown<StatusFilter>(
			{
				all: 'All themes',
				listed: 'Listed',
				former: 'No longer listed',
				never: 'Never listed',
			},
			this.query.status,
			'Status',
			(status) => this.updateQuery({ status }),
		);
		dropdown<ModeFilter>(
			{ any: 'Dark and light', dark: 'Dark', light: 'Light' },
			this.query.mode,
			'Mode',
			(mode) => this.updateQuery({ mode }),
		);
		dropdown<SortOrder>(
			{
				name: 'Sort by name',
				updated: 'Recently updated',
				'first-listed': 'Newest',
				versions: 'Most versions',
			},
			this.query.sort,
			'Sort',
			(sort) => this.updateQuery({ sort }),
		);
		dropdown<'all' | 'installed'>(
			{ all: 'Any', installed: 'Installed' },
			this.query.installedOnly ? 'installed' : 'all',
			'Installed',
			(v) => this.updateQuery({ installedOnly: v === 'installed' }),
		);
		new ExtraButtonComponent(filters)
			.setIcon('refresh-cw')
			.setTooltip('Refresh the archive index')
			.onClick(() => void this.load(true));

		const summary = view.createDiv({ cls: 'wbt-summary' });
		const grid = view.createDiv({ cls: 'wbt-grid' });
		const sentinel = view.createDiv({ cls: 'wbt-sentinel' });

		const fill = () => {
			const themes = filterThemes(index.themes, this.query, {
				appVersion: this.controller.appVersion,
				showUnsupported: this.controller.settings.showUnsupported,
				installedIds: this.query.installedOnly
					? this.controller.installedIds(index.themes)
					: new Set(),
			});
			summary.setText(
				`${themes.length} ${themes.length === 1 ? 'theme' : 'themes'}` +
					(index.generatedAt
						? ` · archive updated ${formatDate(index.generatedAt)}`
						: ''),
			);
			grid.empty();
			this.observer?.disconnect();
			let shown = 0;
			const more = () => {
				const next = themes.slice(shown, shown + PAGE_SIZE);
				for (const theme of next) {
					renderThemeCard(grid, theme, this.controller, (t) =>
						this.showDetail(t),
					);
				}
				shown += next.length;
				if (shown >= themes.length) this.observer?.disconnect();
			};
			more();
			if (themes.length === 0) {
				grid.createDiv({ cls: 'wbt-empty', text: 'No themes match.' });
			}
			this.observer = new IntersectionObserver(
				(entries) => {
					if (entries.some((e) => e.isIntersecting)) more();
				},
				{ root: this.contentEl, rootMargin: '600px' },
			);
			this.observer.observe(sentinel);
		};

		// Filtering ~1,300 themes on every keystroke is noticeable on mobile.
		const refillSoon = debounce(fill, 150, true);
		search.onChange((value) => {
			this.query.search = value;
			refillSoon();
		});
		this.refill = fill;
		fill();
		this.contentEl.scrollTop = this.listScroll;
		search.inputEl.focus();
	}

	private refill: () => void = () => {};

	private updateQuery(changes: Partial<ThemeQuery>): void {
		Object.assign(this.query, changes);
		this.refill();
	}

	private showDetail(theme: ArchiveTheme): void {
		if (!this.selected) this.listScroll = this.contentEl.scrollTop;
		this.selected = theme;
		this.observer?.disconnect();
		this.contentEl.empty();
		renderThemeDetail(this.contentEl, theme, this.controller, {
			back: () => this.renderList(),
			install: (version) => this.install(theme, version),
			activate: () => this.activate(theme),
			openSettings: () => {
				this.close();
				this.options.openSettings();
			},
		});
		this.contentEl.scrollTop = 0;
	}

	private async install(
		theme: ArchiveTheme,
		version: ArchiveVersion,
	): Promise<void> {
		const reasons: string[] = [];
		let title = `Install ${theme.name} ${version.version}?`;
		let confirmText = 'Install';
		let warning = false;

		const otherId = this.controller.replacedThemeId(theme);
		if (otherId) {
			// Two archived themes share this name and folder.
			const other = this.index?.byId.get(otherId);
			reasons.push(
				`A different theme with the same name${other ? ` (by ${other.author})` : ''} is installed and will be replaced.`,
			);
			confirmText = 'Replace';
			warning = true;
		}
		const state = this.controller.stateOf(theme);
		if (
			state &&
			state.version !== version.version &&
			this.controller.settings.confirmReplace
		) {
			const current =
				state.version ?? state.manifestVersion ?? 'another version';
			title = `Replace ${theme.name}?`;
			reasons.push(
				`Version ${current} is installed. Installing ${version.version} replaces it.`,
			);
			confirmText = 'Replace';
		}
		if (version.remoteHosts?.length) {
			reasons.push(
				`This version loads files from ${version.remoteHosts.join(', ')}. While it's active, Obsidian sends requests to ${version.remoteHosts.length === 1 ? 'that site' : 'those sites'}, which can see your IP address.`,
			);
		}
		if (!this.controller.isSupported(version)) {
			title = 'Install unsupported version?';
			reasons.push(
				`${theme.name} ${version.version} requires Obsidian ${version.minAppVersion ?? ''}, and you have ${this.controller.appVersion}. It may not display correctly.`,
			);
			confirmText = 'Install anyway';
			warning = true;
		}
		if (reasons.length > 0) {
			const ok = await confirm(this.app, {
				title,
				message: reasons.join(' '),
				confirmText,
				warning,
			});
			if (!ok) return;
		}

		try {
			const installed = await this.controller.install(theme, version);
			new Notice(
				installed.active
					? `Installed ${theme.name} ${version.version}.`
					: `Installed ${theme.name} ${version.version}. Select "Use" to switch to it.`,
			);
		} catch (error) {
			new Notice(
				`Couldn't install ${theme.name} ${version.version}: ${error instanceof Error ? error.message : String(error)}`,
			);
		}
		if (!this.closed && this.selected === theme) this.showDetail(theme);
	}

	private activate(theme: ArchiveTheme): void {
		try {
			this.controller.activate(theme);
		} catch (error) {
			new Notice(error instanceof Error ? error.message : String(error));
		}
		if (!this.closed && this.selected === theme) this.showDetail(theme);
	}
}

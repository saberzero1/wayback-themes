import { ButtonComponent, setIcon } from 'obsidian';
import type { ArchiveTheme, ArchiveVersion } from '../archive/types';
import type { ThemeController } from '../controller';
import {
	formatDate,
	neverListedText,
	remoteBadge,
	remoteHostsText,
	renderBadges,
	SOURCE_LABELS,
	STATUS_LABELS,
	themeBadges,
} from './format';
import { renderGallery } from './screenshot';

export interface DetailActions {
	back(): void;
	install(version: ArchiveVersion): Promise<void>;
	activate(): void;
	openSettings(): void;
}

function infoRow(list: HTMLElement, label: string): HTMLElement {
	const row = list.createDiv({ cls: 'wbt-info-row' });
	row.createDiv({ cls: 'wbt-info-label', text: label });
	return row.createDiv({ cls: 'wbt-info-value' });
}

function link(parent: HTMLElement, text: string, href: string): void {
	parent.createEl('a', {
		text,
		href,
		attr: { target: '_blank', rel: 'noopener' },
	});
}

/** The page for one theme: its details and every version it can install. */
export function renderThemeDetail(
	parent: HTMLElement,
	theme: ArchiveTheme,
	controller: ThemeController,
	actions: DetailActions,
): void {
	const root = parent.createDiv({
		cls: 'wbt-detail',
		attr: { 'data-theme-id': theme.id },
	});
	const header = root.createDiv({ cls: 'wbt-detail-header' });
	new ButtonComponent(header)
		.setIcon('arrow-left')
		.setTooltip('Back to all themes')
		.setClass('wbt-back')
		.onClick(() => actions.back());
	header.createEl('h2', { cls: 'wbt-detail-title', text: theme.name });

	const state = controller.stateOf(theme);
	const top = root.createDiv({ cls: 'wbt-detail-top' });
	renderGallery(top, theme, controller);
	const info = top.createDiv({ cls: 'wbt-info' });
	renderBadges(info, themeBadges(theme, state));
	infoRow(info, 'Author').setText(theme.author);
	const repos = infoRow(
		info,
		theme.repos.length > 1 ? 'Repositories' : 'Repository',
	);
	for (const repo of [...theme.repos].reverse()) {
		const line = repos.createDiv();
		link(line, repo, `https://github.com/${repo}`);
		if (repo === theme.repo && theme.repoGone) {
			line.createSpan({ cls: 'wbt-muted', text: ' (deleted)' });
		}
	}
	if (theme.status === 'unlisted') {
		infoRow(info, 'Status').setText(neverListedText(theme));
		infoRow(info, 'Submitted').setText(
			formatDate(theme.neverListed?.submitted),
		);
	} else {
		infoRow(info, 'Status').setText(STATUS_LABELS[theme.status]);
		infoRow(info, 'Listed').setText(
			theme.status === 'listed'
				? `Since ${formatDate(theme.firstListed)}`
				: `${formatDate(theme.firstListed)} to ${formatDate(theme.lastListed)}`,
		);
	}
	if (theme.modes.length > 0) {
		infoRow(info, 'Modes').setText(
			theme.modes
				.map((m) => (m === 'dark' ? 'Dark' : 'Light'))
				.join(', '),
		);
	}
	link(
		infoRow(info, 'Archive'),
		'View archived files',
		controller.client.browseUrl(theme),
	);

	if (state) {
		const installed = root.createDiv({ cls: 'wbt-installed' });
		const icon = installed.createSpan({ cls: 'wbt-installed-icon' });
		setIcon(icon, state.active ? 'check-circle' : 'download');
		const label =
			state.version ?? state.manifestVersion ?? 'unknown version';
		const where =
			state.folder === theme.name
				? ''
				: ` in the "${state.folder}" folder`;
		installed.createSpan({
			text: state.active
				? `Version ${label} is installed${where} and active.`
				: `Version ${label} is installed${where}.`,
		});
		if (!state.active) {
			new ButtonComponent(installed)
				.setButtonText('Use')
				.setCta()
				.setClass('wbt-use')
				.onClick(() => actions.activate());
		}
	}

	renderVersions(root, theme, controller, actions, state?.version);
}

function renderVersions(
	root: HTMLElement,
	theme: ArchiveTheme,
	controller: ThemeController,
	actions: DetailActions,
	installedVersion: string | undefined,
): void {
	root.createEl('h3', { text: 'Versions' });
	const versions = controller.versionsOf(theme);
	const hidden = theme.versions.length - versions.length;
	if (hidden > 0) {
		const note = root.createDiv({ cls: 'wbt-note' });
		note.appendText(
			`${hidden} ${hidden === 1 ? 'version requires' : 'versions require'} a newer version of Obsidian and ${hidden === 1 ? 'is' : 'are'} hidden. `,
		);
		const show = note.createEl('a', {
			text: 'Show unsupported versions',
			href: '#',
		});
		show.addEventListener('click', (event) => {
			event.preventDefault();
			actions.openSettings();
		});
	}

	if (versions.length === 0) {
		root.createDiv({
			cls: 'wbt-empty',
			text: 'No archived version of this theme supports your version of Obsidian.',
		});
		return;
	}

	const busy = controller.isInstalling(theme);
	const table = root.createEl('table', { cls: 'wbt-versions' });
	const head = table.createEl('thead').createEl('tr');
	for (const label of ['Version', 'Date', 'Requires', 'Source', '']) {
		head.createEl('th', { text: label });
	}
	const body = table.createEl('tbody');
	for (const version of versions) {
		const row = body.createEl('tr', {
			attr: { 'data-version': version.version },
		});
		const supported = controller.isSupported(version);
		if (!supported) row.addClass('wbt-unsupported');
		const name = row.createEl('td', {
			cls: 'wbt-version-name',
			text: version.version,
		});
		if (version.version === installedVersion) {
			name.createSpan({
				cls: ['wbt-badge', 'wbt-badge-installed'],
				text: 'Installed',
			});
		}
		if (version.version === theme.latest) {
			const title = theme.repoGone
				? "The version Obsidian's theme browser installed when the repository was last seen"
				: "The version Obsidian's theme browser installs";
			name.createSpan({
				cls: ['wbt-badge', 'wbt-badge-current'],
				text: 'Current',
				attr: { title, 'aria-label': title },
			});
		}
		const remote = remoteBadge(version);
		if (remote) {
			row.addClass('wbt-remote');
			name.createSpan({
				cls: ['wbt-badge', remote.cls],
				text: remote.text,
				attr: {
					title: remoteHostsText(version),
					'aria-label': remoteHostsText(version),
				},
			});
		}
		// Shown instead of the date and requirement columns on narrow screens.
		const meta = name.createDiv({ cls: 'wbt-version-meta' });
		meta.createSpan({ text: formatDate(version.date) });
		if (version.minAppVersion) {
			meta.createSpan({
				cls: supported ? undefined : 'wbt-warning-text',
				text: ` · Requires ${version.minAppVersion}`,
			});
		}
		if (remote) {
			meta.createDiv({
				cls: 'wbt-remote-hosts',
				text: remoteHostsText(version),
			});
		}
		row.createEl('td', { text: formatDate(version.date) });
		const requires = row.createEl('td', {
			text: version.minAppVersion ?? '—',
		});
		if (!supported) {
			requires.setAttr(
				'aria-label',
				'Requires a newer version of Obsidian',
			);
			requires.addClass('wbt-warning-text');
		}
		row.createEl('td', {
			text: version.source
				? (SOURCE_LABELS[version.source] ?? version.source)
				: '—',
		});
		const action = row.createEl('td', { cls: 'wbt-version-action' });
		const label =
			version.version === installedVersion ? 'Reinstall' : 'Install';
		const button = new ButtonComponent(action)
			.setButtonText(busy ? 'Installing…' : label)
			.setDisabled(busy)
			.setClass('wbt-install');
		button.onClick(async () => {
			// One install at a time: lock every row until this one is done.
			const buttons = Array.from(
				table.querySelectorAll<HTMLButtonElement>('button.wbt-install'),
			);
			for (const b of buttons) b.disabled = true;
			button.setButtonText('Installing…');
			try {
				await actions.install(version);
			} finally {
				// The view is re-rendered after an install; this covers a cancel.
				for (const b of buttons) b.disabled = false;
				button.setButtonText(label);
			}
		});
	}
}

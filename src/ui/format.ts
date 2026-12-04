import type {
	ArchiveTheme,
	ArchiveVersion,
	ThemeStatus,
} from '../archive/types';
import type { InstalledState } from '../themes/installer';

export function formatDate(iso: string | undefined): string {
	if (!iso) return '—';
	const date = new Date(iso);
	return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString();
}

export const STATUS_LABELS: Record<ThemeStatus, string> = {
	listed: 'Listed',
	delisted: 'No longer listed',
	removed: 'Removed',
	unlisted: 'Never listed',
};

/** Explains a theme that was submitted but never listed. */
export function neverListedText(theme: ArchiveTheme): string {
	const why = theme.neverListed?.why;
	return `Submitted to Obsidian's community themes but never listed${why ? `: ${why}` : ''}.`;
}

export const SOURCE_LABELS: Record<string, string> = {
	release: 'GitHub release',
	commit: 'Repository history',
	branch: 'Other branch or tag',
	'quartz-themes': 'Quartz Themes snapshot',
	jsdelivr: 'jsDelivr cache',
	vault: 'Copy from a public vault',
};

export interface Badge {
	text: string;
	cls: string;
	/** Tooltip with details. */
	title?: string;
}

/** Explains which sites a version loads files from. */
export function remoteHostsText(version: ArchiveVersion): string {
	return `Loads files from ${(version.remoteHosts ?? []).join(', ')}`;
}

export function remoteBadge(version: ArchiveVersion): Badge | null {
	if (!version.remoteHosts?.length) return null;
	return {
		text: 'Remote resources',
		cls: 'wbt-badge-remote',
		title: remoteHostsText(version),
	};
}

/** The small labels shown on cards and in the detail view. */
/**
 * The labels for a theme. `latest` is the theme's current version offered to
 * this user: its remote resources are flagged, since that's what they'd install.
 */
export function themeBadges(
	theme: ArchiveTheme,
	state: InstalledState | null,
	latest?: ArchiveVersion,
): Badge[] {
	const badges: Badge[] = [];
	if (state?.active) badges.push({ text: 'Active', cls: 'wbt-badge-active' });
	else if (state)
		badges.push({ text: 'Installed', cls: 'wbt-badge-installed' });
	if (theme.status !== 'listed') {
		const badge: Badge = {
			text: STATUS_LABELS[theme.status],
			cls: 'wbt-badge-unlisted',
		};
		if (theme.status === 'unlisted') badge.title = neverListedText(theme);
		badges.push(badge);
	}
	if (theme.repoGone) {
		badges.push({ text: 'Repository gone', cls: 'wbt-badge-gone' });
	}
	const remote = latest && remoteBadge(latest);
	if (remote) badges.push(remote);
	return badges;
}

export function renderBadges(parent: HTMLElement, badges: Badge[]): void {
	if (badges.length === 0) return;
	const wrap = parent.createDiv({ cls: 'wbt-badges' });
	for (const badge of badges) {
		const el = wrap.createSpan({
			cls: ['wbt-badge', badge.cls],
			text: badge.text,
		});
		if (badge.title)
			el.setAttrs({ title: badge.title, 'aria-label': badge.title });
	}
}

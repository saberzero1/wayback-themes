import type { ArchiveTheme, ThemeStatus } from '../archive/types';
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
};

export const SOURCE_LABELS: Record<string, string> = {
	release: 'GitHub release',
	commit: 'Repository history',
	'quartz-themes': 'Quartz Themes snapshot',
	jsdelivr: 'jsDelivr cache',
	vault: 'Copy from a public vault',
};

export interface Badge {
	text: string;
	cls: string;
}

/** The small labels shown on cards and in the detail view. */
export function themeBadges(
	theme: ArchiveTheme,
	state: InstalledState | null,
): Badge[] {
	const badges: Badge[] = [];
	if (state?.active) badges.push({ text: 'Active', cls: 'wbt-badge-active' });
	else if (state)
		badges.push({ text: 'Installed', cls: 'wbt-badge-installed' });
	if (theme.status !== 'listed') {
		badges.push({
			text: STATUS_LABELS[theme.status],
			cls: 'wbt-badge-unlisted',
		});
	}
	if (theme.repoGone) {
		badges.push({ text: 'Repository gone', cls: 'wbt-badge-gone' });
	}
	return badges;
}

export function renderBadges(parent: HTMLElement, badges: Badge[]): void {
	if (badges.length === 0) return;
	const wrap = parent.createDiv({ cls: 'wbt-badges' });
	for (const badge of badges) {
		wrap.createSpan({ cls: ['wbt-badge', badge.cls], text: badge.text });
	}
}

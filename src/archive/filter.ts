import { lastUpdated, latestSupportedVersion } from '../themes/version';
import type { ArchiveTheme, ThemeMode } from './types';

/** `former`: delisted or removed. `never`: submitted but never listed. */
export type StatusFilter = 'all' | 'listed' | 'former' | 'never';
export type ModeFilter = 'any' | ThemeMode;
export type SortOrder = 'name' | 'updated' | 'versions' | 'first-listed';

export interface ThemeQuery {
	search: string;
	status: StatusFilter;
	mode: ModeFilter;
	sort: SortOrder;
	installedOnly: boolean;
}

export const DEFAULT_QUERY: ThemeQuery = {
	search: '',
	status: 'all',
	mode: 'any',
	sort: 'name',
	installedOnly: false,
};

export interface FilterContext {
	appVersion: string;
	/** Show themes whose every version needs a newer Obsidian. */
	showUnsupported: boolean;
	/** Ids of themes that are currently installed. */
	installedIds: ReadonlySet<string>;
}

function normalize(text: string): string {
	return text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

function matchesSearch(theme: ArchiveTheme, terms: string[]): boolean {
	if (terms.length === 0) return true;
	const haystack = normalize(
		[theme.name, theme.id, theme.author, ...theme.repos].join(' '),
	);
	return terms.every((term) => haystack.includes(term));
}

function statusGroup(theme: ArchiveTheme): StatusFilter {
	switch (theme.status) {
		case 'listed':
			return 'listed';
		case 'unlisted':
			return 'never';
		default:
			return 'former';
	}
}

/** When a theme first appeared: listed, or submitted for never-listed themes. */
function firstSeen(theme: ArchiveTheme): string {
	return theme.firstListed ?? theme.neverListed?.submitted ?? '';
}

/** Filters and sorts the archive's themes for the browser. */
export function filterThemes(
	themes: readonly ArchiveTheme[],
	query: ThemeQuery,
	ctx: FilterContext,
): ArchiveTheme[] {
	const terms = normalize(query.search).split(/\s+/).filter(Boolean);
	const result = themes.filter((theme) => {
		if (query.status !== 'all' && statusGroup(theme) !== query.status)
			return false;
		if (query.mode !== 'any' && !theme.modes.includes(query.mode)) {
			return false;
		}
		if (query.installedOnly && !ctx.installedIds.has(theme.id))
			return false;
		if (
			!ctx.showUnsupported &&
			!latestSupportedVersion(theme, ctx.appVersion)
		) {
			return false;
		}
		return matchesSearch(theme, terms);
	});
	const byName = (a: ArchiveTheme, b: ArchiveTheme) =>
		a.name.localeCompare(b.name);
	switch (query.sort) {
		case 'updated':
			return result.sort(
				(a, b) =>
					lastUpdated(b).localeCompare(lastUpdated(a)) ||
					byName(a, b),
			);
		case 'versions':
			return result.sort(
				(a, b) => b.versions.length - a.versions.length || byName(a, b),
			);
		case 'first-listed':
			return result.sort(
				(a, b) =>
					firstSeen(b).localeCompare(firstSeen(a)) || byName(a, b),
			);
		case 'name':
			return result.sort(byName);
	}
}

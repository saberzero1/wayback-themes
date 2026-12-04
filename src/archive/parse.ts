import type {
	ArchiveIndex,
	ArchiveTheme,
	ArchiveVersion,
	ThemeMode,
	ThemePreviews,
	ThemeStatus,
} from './types';

/** The `index.json` schema version this plugin understands. */
export const SUPPORTED_SCHEMA = 1;

export class IndexFormatError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'IndexFormatError';
	}
}

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function str(value: unknown): string | undefined {
	return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function strings(value: unknown): string[] {
	return Array.isArray(value)
		? value.filter((v): v is string => typeof v === 'string')
		: [];
}

/**
 * A file path inside the theme's folder: relative, with no `..`, `.` or empty
 * segments, so it can't point anywhere else in the archive.
 */
function isThemePath(path: string): boolean {
	return (
		!path.includes('\\') &&
		path.split('/').every((s) => s !== '' && s !== '.' && s !== '..')
	);
}

function parsePreviews(raw: unknown): ThemePreviews {
	const list = (value: unknown) => [
		...new Set(strings(value).filter(isThemePath)),
	];
	return isObject(raw)
		? { desktop: list(raw.desktop), mobile: list(raw.mobile) }
		: { desktop: [], mobile: [] };
}

const STATUSES: ThemeStatus[] = ['listed', 'delisted', 'removed', 'unlisted'];
const MODES: ThemeMode[] = ['dark', 'light'];

function parseVersion(raw: unknown): ArchiveVersion | null {
	if (!isObject(raw)) return null;
	const version = str(raw.version);
	const css = raw.css;
	if (!version || (css !== 'theme.css' && css !== 'obsidian.css')) {
		return null;
	}
	const parsed: ArchiveVersion = {
		version,
		cssFile: css,
		hasManifest: raw.manifest === true,
	};
	const minAppVersion = str(raw.min_app_version);
	if (minAppVersion) parsed.minAppVersion = minAppVersion;
	const remoteHosts = [
		...new Set(strings(raw.remote_hosts).map((h) => h.toLowerCase())),
	].sort();
	if (remoteHosts.length > 0) parsed.remoteHosts = remoteHosts;
	const source = str(raw.source);
	if (source) parsed.source = source;
	const repo = str(raw.repo);
	if (repo) parsed.repo = repo;
	const date = str(raw.date);
	if (date) parsed.date = date;
	return parsed;
}

function parseTheme(id: string, raw: unknown): ArchiveTheme | null {
	if (!isObject(raw)) return null;
	const name = str(raw.name);
	const repo = str(raw.repo);
	if (!name || !repo || !Array.isArray(raw.versions)) return null;
	const versions = raw.versions
		.map(parseVersion)
		.filter((v): v is ArchiveVersion => v !== null);
	if (versions.length === 0) return null;
	const status = STATUSES.find((s) => s === raw.status) ?? 'listed';
	const repos = strings(raw.repos);
	const theme: ArchiveTheme = {
		id,
		name,
		// Resolved against the other themes' names in parseIndex().
		formerNames: strings(raw.names)
			.filter((n) => n !== name)
			.reverse(),
		author: str(raw.author) ?? repo.split('/')[0] ?? '',
		repo,
		repos: repos.length > 0 ? repos : [repo],
		status,
		repoGone: raw.repo_gone === true,
		modes: MODES.filter((m) => strings(raw.modes).includes(m)),
		screenshot: str(raw.screenshot) ?? null,
		previews: parsePreviews(raw.previews),
		versions,
	};
	const latest = str(raw.latest);
	if (latest && versions.some((v) => v.version === latest)) {
		theme.latest = latest;
	}
	const firstListed = str(raw.first_listed);
	if (firstListed) theme.firstListed = firstListed;
	const lastListed = str(raw.last_listed);
	if (lastListed) theme.lastListed = lastListed;
	if (status === 'unlisted') {
		const info = isObject(raw.unlisted) ? raw.unlisted : {};
		theme.neverListed = {};
		const submitted = str(info.submitted);
		if (submitted) theme.neverListed.submitted = submitted;
		const why = str(info.why);
		if (why) theme.neverListed.why = why;
	}
	return theme;
}

/**
 * Validates and converts the archive's `index.json`. Malformed themes and
 * versions are skipped rather than failing the whole index, so one bad entry
 * can't break the browser.
 */
export function parseIndex(raw: unknown): ArchiveIndex {
	if (!isObject(raw) || !isObject(raw.themes)) {
		throw new IndexFormatError(
			'The archive index is not in a known format.',
		);
	}
	if (raw.schema !== SUPPORTED_SCHEMA) {
		throw new IndexFormatError(
			`The archive index uses schema ${String(raw.schema)}, but this plugin only understands schema ${SUPPORTED_SCHEMA}. Update the plugin.`,
		);
	}
	const themes: ArchiveTheme[] = [];
	for (const [id, entry] of Object.entries(raw.themes)) {
		const theme = parseTheme(id, entry);
		if (theme) themes.push(theme);
	}
	themes.sort((a, b) => a.name.localeCompare(b.name));
	// A former name now used by another theme (e.g. a name taken over after
	// the original was delisted) belongs to that theme, not this one.
	const currentNames = new Set(themes.map((t) => t.name));
	for (const theme of themes) {
		theme.formerNames = [...new Set(theme.formerNames)].filter(
			(n) => !currentNames.has(n),
		);
	}
	const index: ArchiveIndex = {
		themes,
		byId: new Map(themes.map((t) => [t.id, t])),
	};
	const generatedAt = str(raw.generated_from_date);
	if (generatedAt) index.generatedAt = generatedAt;
	return index;
}

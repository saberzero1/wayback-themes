/**
 * Where a theme stands in Obsidian's community theme list. `unlisted` themes
 * were submitted but never became installable there.
 */
export type ThemeStatus = 'listed' | 'delisted' | 'removed' | 'unlisted';

/** Why a submitted theme never made it into the community list. */
export interface NeverListed {
	/** ISO date the theme was submitted. */
	submitted?: string;
	/** Short reason, e.g. `release scan reported errors`. */
	why?: string;
}

export type ThemeMode = 'dark' | 'light';

/** Which preview set suits the screen: phone screenshots or desktop ones. */
export type PreviewForm = 'desktop' | 'mobile';

export type ThemePreviews = Record<PreviewForm, string[]>;

/** One archived version of a theme. */
export interface ArchiveVersion {
	/** The archive's version directory: `1.2.3`, `legacy-20210101`, ... */
	version: string;
	/** The stylesheet to install: `theme.css`, or `obsidian.css` for pre-0.16 themes. */
	cssFile: 'theme.css' | 'obsidian.css';
	/** Whether the archive kept a `manifest.json` for this version. */
	hasManifest: boolean;
	/** `minAppVersion` from the archived manifest, if it had one. */
	minAppVersion?: string;
	/**
	 * Hosts the stylesheet loads files from (fonts, images). Using such a
	 * version sends requests to them. Absent when it loads nothing remote.
	 */
	remoteHosts?: string[];
	/** Where the archive found this version: `release`, `commit`, ... */
	source?: string;
	/** The repository it came from; absent for copies found elsewhere. */
	repo?: string;
	/** ISO date of the commit or release this version came from. */
	date?: string;
}

/** A theme in the archive, with every archived version. */
export interface ArchiveTheme {
	/** Stable archive id (a slug of the theme's name). */
	id: string;
	/** The theme's current name in the community list. */
	name: string;
	/**
	 * Names the theme was listed under before, newest first, excluding names
	 * another theme currently uses. An older install may be in a folder with
	 * one of these names.
	 */
	formerNames: string[];
	author: string;
	/** The theme's latest GitHub repository (`owner/name`). */
	repo: string;
	/** Every repository the theme was ever listed under, oldest first. */
	repos: string[];
	status: ThemeStatus;
	/** Whether the latest repository no longer exists. */
	repoGone: boolean;
	modes: ThemeMode[];
	/** File name of the archived screenshot, if there is one. */
	screenshot: string | null;
	/**
	 * The community directory's preview images (smaller WebP copies uploaded
	 * by the author), paths relative to the theme's folder, in the author's
	 * order. The first desktop image is the directory's cover. Empty lists
	 * when the theme has none.
	 */
	previews: ThemePreviews;
	firstListed?: string;
	lastListed?: string;
	/** Only for `unlisted` themes, which have no listing dates. */
	neverListed?: NeverListed;
	/**
	 * The version Obsidian's own theme browser installs from `repo` now (the
	 * archive's `latest`), if the archive knows it. Always one of `versions`.
	 */
	latest?: string;
	/**
	 * Versions by version number, lowest first (`legacy-*` snapshots before
	 * numbered ones). Not by date: the last one isn't necessarily the current
	 * one, see `latest`. Never empty.
	 */
	versions: ArchiveVersion[];
}

export interface ArchiveIndex {
	/** When the archive last read Obsidian's community list. */
	generatedAt?: string;
	themes: ArchiveTheme[];
	byId: Map<string, ArchiveTheme>;
}

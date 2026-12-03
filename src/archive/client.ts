import { sha256Hex } from '../utils/hash';
import { parseIndex } from './parse';
import type {
	ArchiveIndex,
	ArchiveTheme,
	ArchiveVersion,
	PreviewForm,
} from './types';

/** The archive repository, served through GitHub's raw file host. Always current. */
export const ARCHIVE_BASE_URL =
	'https://raw.githubusercontent.com/saberzero1/obsidian-theme-archive/master/';

/**
 * The same files through jsDelivr's CDN. Up to 12 hours behind, but cached
 * for a week by the browser and not subject to GitHub's rate limits. Used for
 * preview images, and as a fallback when GitHub fails.
 */
export const ARCHIVE_MIRROR_URL =
	'https://cdn.jsdelivr.net/gh/saberzero1/obsidian-theme-archive@master/';

export const ARCHIVE_REPO_URL =
	'https://github.com/saberzero1/obsidian-theme-archive';

export interface HttpResponse {
	status: number;
	arrayBuffer: ArrayBuffer;
}

/** A GET request. The plugin passes Obsidian's `requestUrl`; tests pass a fake. */
export type HttpGet = (url: string) => Promise<HttpResponse>;

export class ArchiveError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'ArchiveError';
	}
}

/** The files of one archived version, ready to install. */
export interface DownloadedVersion {
	/** The stylesheet, byte for byte as archived. */
	css: ArrayBuffer;
	/** The archived manifest, or null if the version had none. */
	manifest: Record<string, unknown> | null;
}

const decoder = new TextDecoder('utf-8');

function decodeJson(buffer: ArrayBuffer): unknown {
	// Some theme manifests start with a byte order mark.
	return JSON.parse(decoder.decode(buffer).replace(/^\uFEFF/, ''));
}

function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function encodePath(...segments: string[]): string {
	return segments.map(encodeURIComponent).join('/');
}

/** Reads the theme archive over HTTP, from the primary host or the mirror. */
export class ArchiveClient {
	constructor(
		public http: HttpGet,
		readonly baseUrl: string = ARCHIVE_BASE_URL,
		readonly mirrorUrl: string | null = ARCHIVE_MIRROR_URL,
	) {}

	/** Hosts to try, in order. */
	private get sources(): string[] {
		return this.mirrorUrl ? [this.baseUrl, this.mirrorUrl] : [this.baseUrl];
	}

	indexUrl(): string {
		return `${this.baseUrl}index.json`;
	}

	fileUrl(themeId: string, version: string, file: string): string {
		return `${this.baseUrl}themes/${encodePath(themeId, version, file)}`;
	}

	/**
	 * The images to show for a theme, in order: the preview set for this form
	 * (phones fall back to the desktop set), or else the archived screenshot.
	 * Each image lists the URLs to try in turn: the mirror first (cached by
	 * the browser, off GitHub's rate limits), then GitHub, which has files
	 * the mirror hasn't picked up yet. The first image, used as the cover,
	 * ends with the screenshot in case its preview can't be loaded.
	 */
	previewImages(theme: ArchiveTheme, form: PreviewForm): string[][] {
		const { desktop, mobile } = theme.previews;
		const previews =
			form === 'mobile' && mobile.length > 0 ? mobile : desktop;
		const screenshot = theme.screenshot
			? this.imageUrls(theme, theme.screenshot)
			: [];
		const images = previews.map((path) => this.imageUrls(theme, path));
		const [cover] = images;
		if (!cover) return screenshot.length > 0 ? [screenshot] : [];
		cover.push(...screenshot);
		return images;
	}

	private imageUrls(theme: ArchiveTheme, path: string): string[] {
		const encoded = encodePath(theme.id, ...path.split('/'));
		return this.sources.reverse().map((base) => `${base}themes/${encoded}`);
	}

	/** Where to view a theme's archived files on GitHub. */
	browseUrl(theme: ArchiveTheme, version?: string): string {
		const path = version
			? encodePath(theme.id, version)
			: encodePath(theme.id);
		return `${ARCHIVE_REPO_URL}/tree/master/themes/${path}`;
	}

	private async get(url: string): Promise<ArrayBuffer> {
		let response: HttpResponse;
		try {
			response = await this.http(url);
		} catch (error) {
			throw new ArchiveError(
				`Couldn't reach the theme archive: ${error instanceof Error ? error.message : String(error)}`,
			);
		}
		if (response.status === 429) {
			throw new ArchiveError(
				'The theme archive is limiting requests from your network right now. Try again in a few minutes.',
			);
		}
		if (response.status < 200 || response.status >= 300) {
			throw new ArchiveError(
				`The theme archive returned HTTP ${response.status} for ${url}`,
			);
		}
		return response.arrayBuffer;
	}

	/**
	 * Runs `load` against each source in turn until one succeeds. If all
	 * fail, throws the primary source's error, which is the most relevant.
	 */
	private async fromAnySource<T>(
		load: (base: string) => Promise<T>,
	): Promise<T> {
		let firstError: unknown;
		for (const base of this.sources) {
			try {
				return await load(base);
			} catch (error) {
				firstError ??= error;
			}
		}
		throw firstError;
	}

	/** Downloads the raw index text (cached as-is by the plugin). */
	async fetchIndexText(): Promise<string> {
		return this.fromAnySource(async (base) => {
			const text = decoder.decode(await this.get(`${base}index.json`));
			JSON.parse(text); // A truncated response should fall through to the mirror.
			return text;
		});
	}

	async fetchIndex(): Promise<ArchiveIndex> {
		return parseIndex(JSON.parse(await this.fetchIndexText()));
	}

	/**
	 * Downloads a version's stylesheet and manifest and checks them against
	 * the sha256 hashes in its `archive.json`, so a truncated or corrupted
	 * download is never installed. All files of one attempt come from the
	 * same source.
	 */
	async fetchVersion(
		theme: ArchiveTheme,
		version: ArchiveVersion,
	): Promise<DownloadedVersion> {
		return this.fromAnySource((base) =>
			this.fetchVersionFrom(base, theme, version),
		);
	}

	private async fetchVersionFrom(
		base: string,
		theme: ArchiveTheme,
		version: ArchiveVersion,
	): Promise<DownloadedVersion> {
		const url = (file: string) =>
			`${base}themes/${encodePath(theme.id, version.version, file)}`;
		const [meta, css, manifest] = await Promise.all([
			this.get(url('archive.json')).then(decodeJson),
			this.get(url(version.cssFile)),
			version.hasManifest ? this.get(url('manifest.json')) : null,
		]);
		const hashes = isObject(meta) && isObject(meta.files) ? meta.files : {};
		await verify(version.cssFile, css, hashes[version.cssFile]);
		if (manifest) {
			await verify('manifest.json', manifest, hashes['manifest.json']);
		}

		let parsedManifest: Record<string, unknown> | null = null;
		if (manifest) {
			try {
				const value = decodeJson(manifest);
				if (isObject(value)) parsedManifest = value;
			} catch {
				// Some archived manifests are invalid JSON; install without it.
			}
		}
		return { css, manifest: parsedManifest };
	}
}

async function verify(
	file: string,
	data: ArrayBuffer,
	expected: unknown,
): Promise<void> {
	if (typeof expected !== 'string') return;
	const actual = await sha256Hex(data);
	if (actual !== null && actual !== expected.toLowerCase()) {
		throw new ArchiveError(
			`The downloaded ${file} doesn't match the archive's checksum. Try again later.`,
		);
	}
}

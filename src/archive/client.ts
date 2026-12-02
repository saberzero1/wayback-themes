import { sha256Hex } from '../utils/hash';
import { parseIndex } from './parse';
import type { ArchiveIndex, ArchiveTheme, ArchiveVersion } from './types';

/** The archive repository, served through GitHub's raw file host. */
export const ARCHIVE_BASE_URL =
	'https://raw.githubusercontent.com/saberzero1/obsidian-theme-archive/master/';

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

/** Reads the theme archive over HTTP. */
export class ArchiveClient {
	constructor(
		public http: HttpGet,
		readonly baseUrl: string = ARCHIVE_BASE_URL,
	) {}

	indexUrl(): string {
		return `${this.baseUrl}index.json`;
	}

	fileUrl(themeId: string, version: string, file: string): string {
		return `${this.baseUrl}themes/${[themeId, version, file].map(encodeURIComponent).join('/')}`;
	}

	screenshotUrl(theme: ArchiveTheme): string | null {
		if (!theme.screenshot) return null;
		return `${this.baseUrl}themes/${encodeURIComponent(theme.id)}/${encodeURIComponent(theme.screenshot)}`;
	}

	/** Where to view a theme's archived files on GitHub. */
	browseUrl(theme: ArchiveTheme, version?: string): string {
		const path = version
			? `${encodeURIComponent(theme.id)}/${encodeURIComponent(version)}`
			: encodeURIComponent(theme.id);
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
		if (response.status < 200 || response.status >= 300) {
			throw new ArchiveError(
				`The theme archive returned HTTP ${response.status} for ${url}`,
			);
		}
		return response.arrayBuffer;
	}

	/** Downloads the raw index text (cached as-is by the plugin). */
	async fetchIndexText(): Promise<string> {
		return decoder.decode(await this.get(this.indexUrl()));
	}

	async fetchIndex(): Promise<ArchiveIndex> {
		return parseIndex(JSON.parse(await this.fetchIndexText()));
	}

	/**
	 * Downloads a version's stylesheet and manifest and checks them against
	 * the sha256 hashes in its `archive.json`, so a truncated or corrupted
	 * download is never installed.
	 */
	async fetchVersion(
		theme: ArchiveTheme,
		version: ArchiveVersion,
	): Promise<DownloadedVersion> {
		const url = (file: string) =>
			this.fileUrl(theme.id, version.version, file);
		const [meta, css, manifest] = await Promise.all([
			this.get(url('archive.json')).then(decodeJson),
			this.get(url(version.cssFile)),
			version.hasManifest ? this.get(url('manifest.json')) : null,
		]);
		const hashes = isObject(meta) && isObject(meta.files) ? meta.files : {};
		await verify(version.cssFile, css, hashes[version.cssFile]);
		if (manifest)
			await verify('manifest.json', manifest, hashes['manifest.json']);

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

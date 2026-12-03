import { describe, expect, it } from 'vitest';
import {
	ARCHIVE_BASE_URL,
	ARCHIVE_MIRROR_URL,
	ArchiveClient,
	ArchiveError,
} from '../../src/archive/client';
import {
	FIXTURE_BASE_URL,
	FIXTURE_MIRROR_URL,
	fixtureHttp,
} from '../helpers/fixture-archive';

const client = (
	http = fixtureHttp(),
	mirror: string | null = FIXTURE_MIRROR_URL,
) => new ArchiveClient(http, FIXTURE_BASE_URL, mirror);
const tampered = new TextEncoder().encode('tampered');

describe('ArchiveClient URLs', () => {
	it('defaults to GitHub with jsDelivr as the mirror', () => {
		const c = new ArchiveClient(fixtureHttp());
		expect(c.indexUrl()).toBe(`${ARCHIVE_BASE_URL}index.json`);
		expect(c.mirrorUrl).toBe(ARCHIVE_MIRROR_URL);
		expect(ARCHIVE_MIRROR_URL).toMatch(
			/^https:\/\/cdn\.jsdelivr\.net\/gh\//,
		);
	});

	it('encodes path segments', () => {
		expect(client().fileUrl('a b', '1.0.0+x', 'theme.css')).toBe(
			`${FIXTURE_BASE_URL}themes/a%20b/1.0.0%2Bx/theme.css`,
		);
	});

	describe('previewImages', () => {
		const both = (path: string) => [
			`${FIXTURE_MIRROR_URL}themes/aurora/${path}`,
			`${FIXTURE_BASE_URL}themes/aurora/${path}`,
		];
		const themeOf = async (id: string) =>
			(await client().fetchIndex()).byId.get(id)!;

		it('lists the desktop previews, mirror first, the cover falling back to the screenshot', async () => {
			expect(
				client().previewImages(await themeOf('aurora'), 'desktop'),
			).toEqual([
				[...both('previews/101.webp'), ...both('screenshot.png')],
				both('previews/102.webp'),
			]);
		});

		it('uses the mobile previews for phones', async () => {
			expect(
				client().previewImages(await themeOf('aurora'), 'mobile'),
			).toEqual([
				[...both('previews/201.webp'), ...both('screenshot.png')],
			]);
		});

		it('falls back to the desktop previews, then the screenshot', async () => {
			const aurora = await themeOf('aurora');
			const desktopOnly = {
				...aurora,
				previews: { desktop: ['previews/101.webp'], mobile: [] },
			};
			expect(client().previewImages(desktopOnly, 'mobile')).toEqual([
				[...both('previews/101.webp'), ...both('screenshot.png')],
			]);
			const none = { ...aurora, previews: { desktop: [], mobile: [] } };
			expect(client().previewImages(none, 'mobile')).toEqual([
				both('screenshot.png'),
			]);
			expect(
				client().previewImages(
					{ ...none, screenshot: null },
					'desktop',
				),
			).toEqual([]);
		});

		it('uses only the primary without a mirror, and encodes paths', async () => {
			const aurora = await themeOf('aurora');
			const odd = {
				...aurora,
				id: 'a b',
				screenshot: null,
				previews: { desktop: ['previews/x y.webp'], mobile: [] },
			};
			expect(
				client(fixtureHttp(), null).previewImages(odd, 'desktop'),
			).toEqual([
				[`${FIXTURE_BASE_URL}themes/a%20b/previews/x%20y.webp`],
			]);
		});
	});

	it('links to the archive on GitHub', async () => {
		const aurora = (await client().fetchIndex()).byId.get('aurora')!;
		expect(client().browseUrl(aurora, '1.0.0')).toBe(
			'https://github.com/saberzero1/obsidian-theme-archive/tree/master/themes/aurora/1.0.0',
		);
		expect(client().browseUrl(aurora)).toMatch(/themes\/aurora$/);
	});
});

describe('ArchiveClient.fetchIndex', () => {
	it('fetches and parses the index from the primary', async () => {
		const http = fixtureHttp();
		expect((await client(http).fetchIndex()).themes).toHaveLength(4);
		expect(http.requests).toEqual([`${FIXTURE_BASE_URL}index.json`]);
	});

	it('falls back to the mirror when the primary fails', async () => {
		for (const failure of [503, 429, new Error('offline')]) {
			const http = fixtureHttp({
				[`${FIXTURE_BASE_URL}index.json`]: failure,
			});
			expect((await client(http).fetchIndex()).themes).toHaveLength(4);
			expect(http.requests).toEqual([
				`${FIXTURE_BASE_URL}index.json`,
				`${FIXTURE_MIRROR_URL}index.json`,
			]);
		}
	});

	it('falls back to the mirror when the primary sends truncated JSON', async () => {
		const http = fixtureHttp({
			[`${FIXTURE_BASE_URL}index.json`]: new TextEncoder().encode(
				'{"schema":1,"th',
			),
		});
		expect((await client(http).fetchIndex()).themes).toHaveLength(4);
	});

	it("reports the primary's error when every source fails", async () => {
		await expect(
			client(fixtureHttp({ 'index.json': 503 })).fetchIndex(),
		).rejects.toThrow(/HTTP 503/);
		await expect(
			client(fixtureHttp({ 'index.json': 503 }), null).fetchIndex(),
		).rejects.toThrow(ArchiveError);
	});

	it('explains rate limiting', async () => {
		await expect(
			client(fixtureHttp({ 'index.json': 429 })).fetchIndex(),
		).rejects.toThrow(/limiting requests from your network/);
	});

	it('reports network errors', async () => {
		const c = client(fixtureHttp({ 'index.json': new Error('offline') }));
		await expect(c.fetchIndex()).rejects.toThrow(
			/Couldn't reach the theme archive: offline/,
		);
	});
});

describe('ArchiveClient.fetchVersion', () => {
	const load = async (
		http = fixtureHttp(),
		mirror: string | null = FIXTURE_MIRROR_URL,
	) => {
		const c = client(http, mirror);
		const index = await c.fetchIndex();
		return { c, index, aurora: index.byId.get('aurora')! };
	};

	it('downloads a version with its manifest', async () => {
		const { c, aurora } = await load();
		const files = await c.fetchVersion(aurora, aurora.versions[2]!);
		expect(new TextDecoder().decode(files.css)).toContain("'aurora@2.0.0'");
		expect(files.manifest).toMatchObject({
			name: 'Aurora',
			version: '2.0.0',
			minAppVersion: '1.0.0',
		});
	});

	it('downloads a legacy version without a manifest', async () => {
		const http = fixtureHttp();
		const { c, aurora } = await load(http);
		const files = await c.fetchVersion(aurora, aurora.versions[0]!);
		expect(files.manifest).toBeNull();
		expect(new TextDecoder().decode(files.css)).toContain(
			'legacy-20210101',
		);
		expect(http.requests.some((u) => u.endsWith('manifest.json'))).toBe(
			false,
		);
	});

	it('reads manifests that start with a byte order mark', async () => {
		const { c, index } = await load();
		const rose = index.byId.get('rose-pine')!;
		expect(
			(await c.fetchVersion(rose, rose.versions[0]!)).manifest?.name,
		).toBe('Rosé Pine');
	});

	it('rejects files that fail the checksum', async () => {
		const { c, aurora } = await load(
			fixtureHttp({ 'themes/aurora/2.0.0/theme.css': tampered }),
		);
		await expect(
			c.fetchVersion(aurora, aurora.versions[2]!),
		).rejects.toThrow(/checksum/);
	});

	it('retries the whole version from the mirror when the primary copy is bad', async () => {
		const http = fixtureHttp({
			[`${FIXTURE_BASE_URL}themes/aurora/2.0.0/theme.css`]: tampered,
		});
		const { c, aurora } = await load(http);
		const files = await c.fetchVersion(aurora, aurora.versions[2]!);
		expect(new TextDecoder().decode(files.css)).toContain("'aurora@2.0.0'");
		// archive.json, the stylesheet and the manifest all came from the mirror.
		expect(
			http.requests.filter((u) => u.startsWith(FIXTURE_MIRROR_URL)),
		).toHaveLength(3);
	});

	it('fails for a version the archive does not have', async () => {
		const { c, aurora } = await load();
		await expect(
			c.fetchVersion(aurora, {
				version: '9.9.9',
				cssFile: 'theme.css',
				hasManifest: true,
			}),
		).rejects.toThrow(/HTTP 404/);
	});

	it('installs without a manifest when the archived one is invalid JSON', async () => {
		const { c, aurora } = await load(
			fixtureHttp({
				'themes/aurora/2.0.0/manifest.json': new TextEncoder().encode(
					'{ not json',
				),
				'themes/aurora/2.0.0/archive.json': new TextEncoder().encode(
					JSON.stringify({ files: {} }),
				),
			}),
		);
		expect(
			(await c.fetchVersion(aurora, aurora.versions[2]!)).manifest,
		).toBeNull();
	});
});

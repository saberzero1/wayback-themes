import { describe, expect, it } from 'vitest';
import { ArchiveClient, ArchiveError } from '../../src/archive/client';
import { FIXTURE_BASE_URL, fixtureHttp } from '../helpers/fixture-archive';

const client = (http = fixtureHttp()) =>
	new ArchiveClient(http, FIXTURE_BASE_URL);

describe('ArchiveClient', () => {
	it('builds encoded URLs', () => {
		const c = new ArchiveClient(fixtureHttp());
		expect(c.indexUrl()).toBe(
			'https://raw.githubusercontent.com/saberzero1/obsidian-theme-archive/master/index.json',
		);
		expect(c.fileUrl('a b', '1.0.0+x', 'theme.css')).toMatch(
			/themes\/a%20b\/1\.0\.0%2Bx\/theme\.css$/,
		);
	});

	it('fetches and parses the index', async () => {
		const index = await client().fetchIndex();
		expect(index.themes).toHaveLength(4);
	});

	it('builds screenshot and browse URLs', async () => {
		const c = client();
		const index = await c.fetchIndex();
		expect(c.screenshotUrl(index.byId.get('aurora')!)).toBe(
			`${FIXTURE_BASE_URL}themes/aurora/screenshot.png`,
		);
		expect(c.screenshotUrl(index.byId.get('old-paper')!)).toBeNull();
		expect(c.browseUrl(index.byId.get('aurora')!, '1.0.0')).toBe(
			'https://github.com/saberzero1/obsidian-theme-archive/tree/master/themes/aurora/1.0.0',
		);
		expect(c.browseUrl(index.byId.get('aurora')!)).toMatch(
			/themes\/aurora$/,
		);
	});

	it('downloads a version with its manifest', async () => {
		const c = client();
		const aurora = (await c.fetchIndex()).byId.get('aurora')!;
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
		const c = client(http);
		const aurora = (await c.fetchIndex()).byId.get('aurora')!;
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
		const c = client();
		const rose = (await c.fetchIndex()).byId.get('rose-pine')!;
		expect(
			(await c.fetchVersion(rose, rose.versions[0]!)).manifest?.name,
		).toBe('Rosé Pine');
	});

	it('rejects files that fail the checksum', async () => {
		const c = client(
			fixtureHttp({
				'themes/aurora/2.0.0/theme.css': new TextEncoder().encode(
					'tampered',
				),
			}),
		);
		const aurora = (await c.fetchIndex()).byId.get('aurora')!;
		await expect(
			c.fetchVersion(aurora, aurora.versions[2]!),
		).rejects.toThrow(/checksum/);
	});

	it('installs without a manifest when the archived one is invalid JSON', async () => {
		const bad = new TextEncoder().encode('{ not json');
		const meta = new TextEncoder().encode(JSON.stringify({ files: {} }));
		const c = client(
			fixtureHttp({
				'themes/aurora/2.0.0/manifest.json': bad,
				'themes/aurora/2.0.0/archive.json': meta,
			}),
		);
		const aurora = (await c.fetchIndex()).byId.get('aurora')!;
		expect(
			(await c.fetchVersion(aurora, aurora.versions[2]!)).manifest,
		).toBeNull();
	});

	it('reports HTTP errors', async () => {
		const c = client(fixtureHttp({ 'index.json': 503 }));
		await expect(c.fetchIndex()).rejects.toThrow(ArchiveError);
		await expect(c.fetchIndex()).rejects.toThrow(/HTTP 503/);
	});

	it('reports network errors', async () => {
		const c = new ArchiveClient(async () => {
			throw new Error('offline');
		}, FIXTURE_BASE_URL);
		await expect(c.fetchIndex()).rejects.toThrow(
			/Couldn't reach the theme archive: offline/,
		);
	});
});

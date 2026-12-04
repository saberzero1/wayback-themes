import { describe, expect, it } from 'vitest';
import { IndexFormatError, parseIndex } from '../../src/archive/parse';
import { fixtureText } from '../helpers/fixture-archive';

const fixture = () =>
	JSON.parse(fixtureText('index.json')) as Record<string, unknown>;

describe('parseIndex', () => {
	it('parses the fixture index, sorted by name', () => {
		const index = parseIndex(fixture());
		expect(index.themes.map((t) => t.name)).toEqual([
			'Aurora',
			'Future Glass',
			'Old Paper',
			'Rosé Pine',
			'Sketchbook',
		]);
		expect(index.generatedAt).toBe('2026-12-01T00:00:00Z');
		expect(index.byId.get('old-paper')?.repoGone).toBe(true);
	});

	it('reads why a never-listed theme was never listed', () => {
		const index = parseIndex(fixture());
		expect(index.byId.get('sketchbook')).toMatchObject({
			status: 'unlisted',
			neverListed: {
				submitted: '2026-05-01T00:00:00Z',
				why: 'release scan reported errors',
			},
		});
		expect(index.byId.get('aurora')?.neverListed).toBeUndefined();
		const bare = parseIndex({
			schema: 1,
			themes: {
				t: {
					name: 'T',
					repo: 'a/t',
					status: 'unlisted',
					unlisted: { submitted: 3 },
					versions: [{ version: '1', css: 'theme.css' }],
				},
				u: {
					name: 'U',
					repo: 'a/u',
					status: 'unlisted',
					versions: [{ version: '1', css: 'theme.css' }],
				},
			},
		});
		expect(bare.byId.get('t')?.neverListed).toEqual({});
		expect(bare.byId.get('u')?.neverListed).toEqual({});
	});

	it('maps version fields', () => {
		const aurora = parseIndex(fixture()).byId.get('aurora');
		expect(aurora?.versions[0]).toEqual({
			version: 'legacy-20210101',
			cssFile: 'obsidian.css',
			hasManifest: false,
			source: 'commit',
			date: '2021-01-01T12:00:00Z',
		});
		expect(aurora?.versions[1]?.minAppVersion).toBe('0.16.0');
		expect(aurora?.repos).toEqual([
			'alice/old-aurora',
			'alice/aurora-theme',
		]);
		expect(aurora?.screenshot).toBe('screenshot.png');
		expect(aurora?.previews).toEqual({
			desktop: ['previews/101.webp', 'previews/102.webp'],
			mobile: ['previews/201.webp'],
		});
	});

	it('keeps only preview paths inside the theme folder', () => {
		const previews = (value: unknown) =>
			parseIndex({
				schema: 1,
				themes: {
					t: {
						name: 'T',
						repo: 'a/t',
						previews: value,
						versions: [{ version: '1', css: 'theme.css' }],
					},
				},
			}).themes[0]?.previews;
		expect(
			previews({
				desktop: [
					'previews/1.webp',
					'previews/1.webp',
					'../other/x.webp',
					'/etc/x.webp',
					'previews//x.webp',
					'previews\\x.webp',
					'./x.webp',
					'',
					7,
				],
			}),
		).toEqual({ desktop: ['previews/1.webp'], mobile: [] });
		expect(previews(['previews/1.webp'])).toEqual({
			desktop: [],
			mobile: [],
		});
		expect(previews({ mobile: 'previews/2.webp' })).toEqual({
			desktop: [],
			mobile: [],
		});
	});

	it('keeps latest only when it names an archived version', () => {
		const parse = (latest: unknown) =>
			parseIndex({
				schema: 1,
				themes: {
					t: {
						name: 'T',
						repo: 'a/t',
						latest,
						versions: [
							{ version: '0.1.1', css: 'theme.css', repo: 'a/t' },
							{ version: '2.0.0', css: 'theme.css' },
						],
					},
				},
			}).themes[0];
		const t = parse('0.1.1');
		expect(t?.latest).toBe('0.1.1');
		expect(t?.versions[0]?.repo).toBe('a/t');
		expect(t?.versions[1]?.repo).toBeUndefined();
		expect(parse('9.9.9')?.latest).toBeUndefined();
		expect(parse(3)?.latest).toBeUndefined();
		expect(parse(undefined)?.latest).toBeUndefined();
	});

	it('rejects unknown formats and schemas', () => {
		expect(() => parseIndex(null)).toThrow(IndexFormatError);
		expect(() => parseIndex({ schema: 1 })).toThrow(IndexFormatError);
		expect(() => parseIndex({ schema: 2, themes: {} })).toThrow(/schema 2/);
	});

	it('skips malformed themes and versions instead of failing', () => {
		const index = parseIndex({
			schema: 1,
			themes: {
				'no-name': {
					repo: 'a/b',
					versions: [{ version: '1.0.0', css: 'theme.css' }],
				},
				'no-versions': { name: 'X', repo: 'a/b', versions: [] },
				'bad-versions': {
					name: 'Bad',
					repo: 'a/b',
					versions: [
						{ version: '1.0.0', css: 'evil.js' },
						'nope',
						{ css: 'theme.css' },
					],
				},
				minimal: {
					name: 'Minimal',
					repo: 'kepano/obsidian-minimal',
					status: 'something-new',
					modes: ['dark', 'sepia', 3],
					versions: [{ version: '1.0.0', css: 'theme.css' }],
				},
			},
		});
		expect(index.themes).toHaveLength(1);
		const minimal = index.themes[0];
		expect(minimal).toMatchObject({
			id: 'minimal',
			author: 'kepano',
			repos: ['kepano/obsidian-minimal'],
			status: 'listed',
			modes: ['dark'],
			screenshot: null,
			previews: { desktop: [], mobile: [] },
			repoGone: false,
		});
		expect(minimal?.versions[0]?.hasManifest).toBe(false);
	});

	it('keeps former names, newest first, except names other themes use now', () => {
		const index = parseIndex(fixture());
		expect(index.byId.get('aurora')?.formerNames).toEqual([
			'Northern Lights',
		]);
		// "Old Paper" is another theme's current name.
		expect(index.byId.get('future-glass')?.formerNames).toEqual([]);
		expect(index.byId.get('rose-pine')?.formerNames).toEqual([]);
		const renamed = parseIndex({
			schema: 1,
			themes: {
				x: {
					name: 'C',
					names: ['A', 'B', 'A', 'C'],
					repo: 'a/x',
					versions: [{ version: '1', css: 'theme.css' }],
				},
			},
		});
		expect(renamed.themes[0]?.formerNames).toEqual(['A', 'B']);
	});

	it('reads the hosts a version loads files from', () => {
		const paper = parseIndex(fixture()).byId.get('old-paper');
		expect(paper?.versions[0]?.remoteHosts).toEqual([
			'fonts.googleapis.com',
			'images.unsplash.com',
		]);
		expect(
			parseIndex(fixture()).byId.get('aurora')?.versions[0]?.remoteHosts,
		).toBeUndefined();
		const index = parseIndex({
			schema: 1,
			themes: {
				x: {
					name: 'X',
					repo: 'a/x',
					versions: [
						{
							version: '1',
							css: 'theme.css',
							remote_hosts: ['B.com', 'a.com', 'b.com', 7],
						},
						{ version: '2', css: 'theme.css', remote_hosts: [] },
					],
				},
			},
		});
		expect(index.themes[0]?.versions.map((v) => v.remoteHosts)).toEqual([
			['a.com', 'b.com'],
			undefined,
		]);
	});
});

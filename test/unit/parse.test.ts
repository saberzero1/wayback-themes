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
		]);
		expect(index.generatedAt).toBe('2026-12-01T00:00:00Z');
		expect(index.byId.get('old-paper')?.repoGone).toBe(true);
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
			repoGone: false,
		});
		expect(minimal?.versions[0]?.hasManifest).toBe(false);
	});
});

import { describe, expect, it } from 'vitest';
import {
	DEFAULT_QUERY,
	filterThemes,
	type ThemeQuery,
} from '../../src/archive/filter';
import { parseIndex } from '../../src/archive/parse';
import { fixtureText } from '../helpers/fixture-archive';

const { themes } = parseIndex(JSON.parse(fixtureText('index.json')));
const ctx = {
	appVersion: '1.8.0',
	showUnsupported: false,
	installedIds: new Set<string>(),
};
const ids = (query: Partial<ThemeQuery>, context = ctx) =>
	filterThemes(themes, { ...DEFAULT_QUERY, ...query }, context).map(
		(t) => t.id,
	);

describe('filterThemes', () => {
	it('hides themes with no supported version by default', () => {
		expect(ids({})).toEqual([
			'aurora',
			'old-paper',
			'rose-pine',
			'sketchbook',
		]);
		expect(ids({}, { ...ctx, showUnsupported: true })).toContain(
			'future-glass',
		);
	});

	it('searches names, authors and repositories, ignoring case and accents', () => {
		expect(ids({ search: 'rose' })).toEqual(['rose-pine']);
		expect(ids({ search: 'ROSÉ' })).toEqual(['rose-pine']);
		expect(ids({ search: 'bob' })).toEqual(['old-paper']);
		expect(ids({ search: 'old-aurora' })).toEqual(['aurora']);
		expect(ids({ search: 'alice aurora' })).toEqual(['aurora']);
		expect(ids({ search: 'nothing-matches' })).toEqual([]);
	});

	it('filters by status', () => {
		expect(ids({ status: 'listed' })).toEqual(['aurora', 'rose-pine']);
		expect(
			ids({ status: 'former' }, { ...ctx, showUnsupported: true }),
		).toEqual(['future-glass', 'old-paper']);
		expect(ids({ status: 'never' })).toEqual(['sketchbook']);
	});

	it('filters by mode', () => {
		expect(ids({ mode: 'light' })).toEqual([
			'aurora',
			'old-paper',
			'sketchbook',
		]);
		expect(ids({ mode: 'dark' })).toEqual(['aurora', 'rose-pine']);
	});

	it('filters to installed themes', () => {
		expect(
			ids(
				{ installedOnly: true },
				{ ...ctx, installedIds: new Set(['rose-pine']) },
			),
		).toEqual(['rose-pine']);
	});

	it('sorts', () => {
		expect(ids({ sort: 'updated' })).toEqual([
			'sketchbook',
			'aurora',
			'rose-pine',
			'old-paper',
		]);
		expect(ids({ sort: 'versions' })).toEqual([
			'aurora',
			'old-paper',
			'rose-pine',
			'sketchbook',
		]);
		// Never-listed themes count from their submission date.
		expect(ids({ sort: 'first-listed' })).toEqual([
			'sketchbook',
			'rose-pine',
			'aurora',
			'old-paper',
		]);
	});
});

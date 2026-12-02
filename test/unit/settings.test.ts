import { describe, expect, it } from 'vitest';
import {
	clampCacheHours,
	DEFAULT_SETTINGS,
	normalizeData,
} from '../../src/settings';

describe('normalizeData', () => {
	it('returns defaults for empty or invalid data', () => {
		for (const raw of [null, undefined, 'x', [], {}]) {
			expect(normalizeData(raw)).toEqual({
				settings: DEFAULT_SETTINGS,
				installed: {},
			});
		}
	});

	it('keeps valid values and replaces invalid ones', () => {
		const data = normalizeData({
			settings: {
				showUnsupported: true,
				showScreenshots: 'yes',
				cacheHours: 100000,
				confirmReplace: false,
			},
			installed: {
				Good: {
					themeId: 'a',
					version: '1.0.0',
					manifestVersion: '1.0.0',
					installedAt: 'now',
				},
				Bad: { themeId: 'a' },
			},
		});
		expect(data.settings).toEqual({
			showUnsupported: true,
			showScreenshots: true,
			cacheHours: 720,
			confirmReplace: false,
		});
		expect(Object.keys(data.installed)).toEqual(['Good']);
	});

	it('does not share the defaults object', () => {
		normalizeData({}).settings.showUnsupported = true;
		expect(DEFAULT_SETTINGS.showUnsupported).toBe(false);
	});
});

describe('clampCacheHours', () => {
	it.each([
		[0, 1],
		[5.4, 5],
		[99999, 720],
		[Number.NaN, 24],
	])('%s → %s', (input, expected) => {
		expect(clampCacheHours(input)).toBe(expected);
	});
});

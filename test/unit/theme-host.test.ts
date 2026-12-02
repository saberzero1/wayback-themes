import type { App } from 'obsidian';
import { describe, expect, it, vi } from 'vitest';
import { createThemeHost } from '../../src/themes/theme-host';

const appWith = (customCss?: object) =>
	({ vault: { configDir: '.config' }, customCss }) as unknown as App;

describe('createThemeHost', () => {
	it("reads Obsidian's theme state", () => {
		const host = createThemeHost(
			appWith({
				theme: 'Aurora',
				themes: { Aurora: { version: '1.0.0' } },
				getThemeFolder: () => '.config/themes',
			}),
		);
		expect(host.themesFolder()).toBe('.config/themes');
		expect(host.activeTheme()).toBe('Aurora');
		expect(host.installedThemes()).toEqual({
			Aurora: { version: '1.0.0' },
		});
	});

	it('refreshes and activates through customCss', async () => {
		const css = {
			readThemes: vi.fn(async () => {}),
			requestLoadTheme: vi.fn(),
			setTheme: vi.fn(),
		};
		const host = createThemeHost(appWith(css));
		await host.refresh();
		expect(css.readThemes).toHaveBeenCalledWith(true);
		expect(css.requestLoadTheme).toHaveBeenCalled();
		host.activate('Aurora');
		expect(css.setTheme).toHaveBeenCalledWith('Aurora');
	});

	it('degrades gracefully when the internal API is missing', async () => {
		const host = createThemeHost(appWith(undefined));
		expect(host.themesFolder()).toBe('.config/themes');
		expect(host.activeTheme()).toBe('');
		expect(host.installedThemes()).toEqual({});
		await expect(host.refresh()).resolves.toBeUndefined();
		expect(() => host.activate('Aurora')).toThrow(/can't switch themes/);
	});
});

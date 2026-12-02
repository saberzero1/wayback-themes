import type { App } from 'obsidian';

/** The subset of an installed theme's manifest the plugin reads. */
export interface InstalledManifest {
	name?: string;
	version?: string;
}

/**
 * The plugin's view of Obsidian's installed themes. Obsidian keeps these in
 * the undocumented `app.customCss`; going through this interface keeps that
 * dependency in one place, and lets tests substitute a fake.
 */
export interface ThemeHost {
	/** `<configDir>/themes`. */
	themesFolder(): string;
	/** Installed themes by folder name. */
	installedThemes(): Record<string, InstalledManifest>;
	/** Folder name of the active theme, or `''` for the default theme. */
	activeTheme(): string;
	/** Re-reads installed themes from disk and reloads the active one. */
	refresh(): Promise<void>;
	/** Makes the theme in this folder the active theme. */
	activate(folder: string): void;
}

interface CustomCss {
	theme?: string;
	themes?: Record<string, InstalledManifest>;
	getThemeFolder?: () => string;
	readThemes?: (reload?: boolean) => unknown;
	requestLoadTheme?: () => void;
	setTheme?: (name: string) => void;
}

function customCss(app: App): CustomCss | undefined {
	return (app as unknown as { customCss?: CustomCss }).customCss;
}

/** A {@link ThemeHost} backed by Obsidian's `app.customCss`. */
export function createThemeHost(app: App): ThemeHost {
	return {
		themesFolder: () =>
			customCss(app)?.getThemeFolder?.() ??
			`${app.vault.configDir}/themes`,
		installedThemes: () => customCss(app)?.themes ?? {},
		activeTheme: () => customCss(app)?.theme ?? '',
		refresh: async () => {
			const css = customCss(app);
			await css?.readThemes?.(true);
			css?.requestLoadTheme?.();
		},
		activate: (folder) => {
			const css = customCss(app);
			if (!css?.setTheme) {
				throw new Error(
					"This version of Obsidian can't switch themes.",
				);
			}
			css.setTheme(folder);
		},
	};
}

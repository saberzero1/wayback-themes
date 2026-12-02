import type { IndexStore } from '../../src/archive/cache';
import type { InstallAdapter } from '../../src/themes/installer';
import type { InstalledManifest, ThemeHost } from '../../src/themes/theme-host';

/** An in-memory vault adapter. */
export class MemoryAdapter implements InstallAdapter {
	readonly files = new Map<string, string | ArrayBuffer>();
	readonly dirs = new Set<string>();

	async exists(path: string): Promise<boolean> {
		return this.files.has(path) || this.dirs.has(path);
	}
	async mkdir(path: string): Promise<void> {
		this.dirs.add(path);
	}
	async write(path: string, data: string): Promise<void> {
		this.files.set(path, data);
	}
	async writeBinary(path: string, data: ArrayBuffer): Promise<void> {
		this.files.set(path, data);
	}
	text(path: string): string | undefined {
		const value = this.files.get(path);
		if (value === undefined) return undefined;
		return typeof value === 'string'
			? value
			: new TextDecoder().decode(value);
	}
}

/** A fake of Obsidian's installed-themes state that reads manifests back from the adapter. */
export class FakeThemeHost implements ThemeHost {
	themes: Record<string, InstalledManifest> = {};
	active = '';
	refreshes = 0;

	constructor(private readonly adapter?: MemoryAdapter) {}

	themesFolder(): string {
		return '.obsidian/themes';
	}
	installedThemes(): Record<string, InstalledManifest> {
		return this.themes;
	}
	activeTheme(): string {
		return this.active;
	}
	async refresh(): Promise<void> {
		this.refreshes++;
		if (!this.adapter) return;
		for (const [path, data] of this.adapter.files) {
			const match = /^\.obsidian\/themes\/([^/]+)\/manifest\.json$/.exec(
				path,
			);
			if (match?.[1] && typeof data === 'string') {
				this.themes[match[1]] = JSON.parse(data) as InstalledManifest;
			}
		}
	}
	activate(folder: string): void {
		if (!this.themes[folder]) throw new Error(`No theme ${folder}`);
		this.active = folder;
	}
}

export class MemoryStore implements IndexStore {
	writes = 0;
	constructor(public data: string | null = null) {}
	async read(): Promise<string | null> {
		return this.data;
	}
	async write(data: string): Promise<void> {
		this.writes++;
		this.data = data;
	}
}

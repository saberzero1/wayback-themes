/**
 * The parts of the `obsidian` module that the unit-tested code imports.
 * UI code (src/ui) and the plugin lifecycle are tested end to end in a real
 * Obsidian instead (test/specs).
 */

export const apiVersion = '1.8.0';

export function normalizePath(path: string): string {
	const normalized = path
		.replace(/([\\/])+/g, '/')
		.replace(/(^\/+|\/+$)/g, '')
		.replace(/\u00A0|\u202F/g, ' ')
		.normalize('NFC');
	return normalized === '' ? '/' : normalized;
}

export const notices: string[] = [];

export class Notice {
	constructor(message: string) {
		notices.push(message);
	}
	hide(): void {}
}

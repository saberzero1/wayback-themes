import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { HttpGet } from '../../src/archive/client';

/** The miniature archive in test/fixtures/archive, laid out like the real one. */
export const FIXTURE_DIR = fileURLToPath(
	new URL('../fixtures/archive', import.meta.url),
);

export const FIXTURE_BASE_URL = 'https://archive.test/';
export const FIXTURE_MIRROR_URL = 'https://mirror.test/';

/** Every fixture file by its path relative to the archive root. */
export function readFixtureFiles(dir = FIXTURE_DIR): Map<string, Uint8Array> {
	const files = new Map<string, Uint8Array>();
	const walk = (path: string) => {
		for (const name of readdirSync(path)) {
			const full = join(path, name);
			if (statSync(full).isDirectory()) walk(full);
			else
				files.set(
					relative(dir, full).split('\\').join('/'),
					readFileSync(full),
				);
		}
	};
	walk(dir);
	return files;
}

export function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
	return bytes.buffer.slice(
		bytes.byteOffset,
		bytes.byteOffset + bytes.byteLength,
	) as ArrayBuffer;
}

export function fixtureText(path: string): string {
	return readFileSync(join(FIXTURE_DIR, path), 'utf8');
}

type Override = Uint8Array | number | Error;

/**
 * A fake HTTP GET that serves the fixture archive from both the primary and
 * the mirror host, and records requested URLs. Override keys are either a
 * full URL (that host only) or an archive path (both hosts); values are the
 * body to serve, an HTTP status, or an error to throw.
 */
export function fixtureHttp(
	overrides: Record<string, Override> = {},
): HttpGet & { requests: string[] } {
	const files = readFixtureFiles();
	const requests: string[] = [];
	const get = async (url: string) => {
		requests.push(url);
		const base = [FIXTURE_BASE_URL, FIXTURE_MIRROR_URL].find((b) =>
			url.startsWith(b),
		);
		const path = base ? decodeURIComponent(url.slice(base.length)) : '';
		const override = overrides[url] ?? overrides[path];
		if (override instanceof Error) throw override;
		if (typeof override === 'number') {
			return { status: override, arrayBuffer: new ArrayBuffer(0) };
		}
		const bytes = override ?? (base ? files.get(path) : undefined);
		if (!bytes) return { status: 404, arrayBuffer: new ArrayBuffer(0) };
		return { status: 200, arrayBuffer: toArrayBuffer(bytes) };
	};
	return Object.assign(get, { requests });
}

import type { ArchiveClient } from './client';
import { parseIndex } from './parse';
import type { ArchiveIndex } from './types';

/** Persists the downloaded index between sessions. */
export interface IndexStore {
	read(): Promise<string | null>;
	write(data: string): Promise<void>;
}

interface CacheFile {
	fetchedAt: number;
	index: unknown;
}

export interface IndexResult {
	index: ArchiveIndex;
	fetchedAt: number;
	/** Set when a refresh failed and an older copy is being used instead. */
	refreshError?: Error;
}

/**
 * Keeps the archive index in memory and on disk, and refreshes it from the
 * network when it's older than the configured maximum age. When the network
 * is unavailable it falls back to the cached copy, however old.
 */
export class IndexRepository {
	private current: IndexResult | null = null;
	private pending: Promise<IndexResult> | null = null;

	constructor(
		private readonly client: ArchiveClient,
		private readonly store: IndexStore,
		private readonly now: () => number = Date.now,
	) {}

	/** The index already in memory, without loading anything. */
	peek(): IndexResult | null {
		return this.current;
	}

	async get(options: {
		maxAgeMs: number;
		force?: boolean;
	}): Promise<IndexResult> {
		// Concurrent callers share one download.
		if (this.pending) return this.pending;
		this.pending = this.load(options).finally(() => {
			this.pending = null;
		});
		return this.pending;
	}

	private async load({
		maxAgeMs,
		force = false,
	}: {
		maxAgeMs: number;
		force?: boolean;
	}): Promise<IndexResult> {
		if (!this.current) this.current = await this.readCache();
		const fresh =
			this.current !== null &&
			this.now() - this.current.fetchedAt < maxAgeMs;
		if (this.current && fresh && !force) return this.current;

		try {
			const text = await this.client.fetchIndexText();
			const raw: unknown = JSON.parse(text);
			const index = parseIndex(raw);
			const fetchedAt = this.now();
			this.current = { index, fetchedAt };
			const file: CacheFile = { fetchedAt, index: raw };
			await this.store.write(JSON.stringify(file)).catch(() => {
				// A failed cache write only costs a download next time.
			});
			return this.current;
		} catch (error) {
			if (!this.current) throw error;
			return {
				...this.current,
				refreshError:
					error instanceof Error ? error : new Error(String(error)),
			};
		}
	}

	private async readCache(): Promise<IndexResult | null> {
		try {
			const text = await this.store.read();
			if (!text) return null;
			const file = JSON.parse(text) as Partial<CacheFile>;
			if (typeof file.fetchedAt !== 'number') return null;
			return { index: parseIndex(file.index), fetchedAt: file.fetchedAt };
		} catch {
			// A corrupt or outdated cache is simply re-downloaded.
			return null;
		}
	}
}

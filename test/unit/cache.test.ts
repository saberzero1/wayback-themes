import { describe, expect, it } from 'vitest';
import { IndexRepository } from '../../src/archive/cache';
import { ArchiveClient } from '../../src/archive/client';
import { MemoryStore } from '../helpers/fakes';
import {
	FIXTURE_BASE_URL,
	fixtureHttp,
	fixtureText,
} from '../helpers/fixture-archive';

const HOUR = 3_600_000;

function setup(store = new MemoryStore(), http = fixtureHttp()) {
	let now = 10 * HOUR;
	const repo = new IndexRepository(
		new ArchiveClient(http, FIXTURE_BASE_URL, null),
		store,
		() => now,
	);
	return { repo, store, http, advance: (ms: number) => (now += ms) };
}

const cached = (fetchedAt: number) =>
	JSON.stringify({ fetchedAt, index: JSON.parse(fixtureText('index.json')) });

describe('IndexRepository', () => {
	it('downloads when nothing is cached, and writes the cache', async () => {
		const { repo, store, http } = setup();
		expect(repo.peek()).toBeNull();
		const result = await repo.get({ maxAgeMs: HOUR });
		expect(result.index.themes).toHaveLength(5);
		expect(http.requests).toHaveLength(1);
		expect(store.writes).toBe(1);
		expect(repo.peek()).toBe(result);
	});

	it('uses a fresh cache without downloading', async () => {
		const { repo, http } = setup(new MemoryStore(cached(10 * HOUR - 1000)));
		await repo.get({ maxAgeMs: HOUR });
		expect(http.requests).toHaveLength(0);
	});

	it('refreshes a stale cache, or when forced', async () => {
		const { repo, http, advance } = setup(
			new MemoryStore(cached(8 * HOUR)),
		);
		await repo.get({ maxAgeMs: HOUR });
		expect(http.requests).toHaveLength(1);
		await repo.get({ maxAgeMs: HOUR });
		expect(http.requests).toHaveLength(1);
		await repo.get({ maxAgeMs: HOUR, force: true });
		expect(http.requests).toHaveLength(2);
		advance(2 * HOUR);
		await repo.get({ maxAgeMs: HOUR });
		expect(http.requests).toHaveLength(3);
	});

	it('falls back to a stale cache when the network fails', async () => {
		const { repo } = setup(
			new MemoryStore(cached(0)),
			fixtureHttp({ 'index.json': 500 }),
		);
		const result = await repo.get({ maxAgeMs: HOUR });
		expect(result.index.themes).toHaveLength(5);
		expect(result.fetchedAt).toBe(0);
		expect(result.refreshError?.message).toMatch(/HTTP 500/);
	});

	it('throws when the network fails and nothing is cached', async () => {
		const { repo } = setup(
			new MemoryStore(),
			fixtureHttp({ 'index.json': 500 }),
		);
		await expect(repo.get({ maxAgeMs: HOUR })).rejects.toThrow(/HTTP 500/);
	});

	it('ignores a corrupt cache', async () => {
		for (const bad of [
			'not json',
			'{"index":{}}',
			JSON.stringify({ fetchedAt: 1, index: { schema: 9 } }),
		]) {
			const { repo, http } = setup(new MemoryStore(bad));
			await repo.get({ maxAgeMs: HOUR });
			expect(http.requests).toHaveLength(1);
		}
	});

	it('shares one download between concurrent callers', async () => {
		const { repo, http } = setup();
		const [a, b] = await Promise.all([
			repo.get({ maxAgeMs: HOUR }),
			repo.get({ maxAgeMs: HOUR }),
		]);
		expect(a).toBe(b);
		expect(http.requests).toHaveLength(1);
	});

	it('survives a failing cache write', async () => {
		const store = new MemoryStore();
		store.write = async () => {
			throw new Error('read-only');
		};
		const { repo } = setup(store);
		await expect(repo.get({ maxAgeMs: HOUR })).resolves.toBeTruthy();
	});
});

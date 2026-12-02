import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		include: ['test/unit/**/*.test.ts'],
		globals: true,
		setupFiles: ['test/unit/setup.ts'],
		coverage: {
			provider: 'v8',
			include: ['src/**/*.ts'],
			// UI and lifecycle code is covered by the e2e suite in a real
			// Obsidian instead (test/specs).
			exclude: [
				'src/**/*.d.ts',
				'src/main.ts',
				'src/commands/**',
				'src/ui/**',
			],
			reporter: ['text', 'text-summary'],
			// A ratchet, not a target: raise these by hand when coverage
			// improves so it can never silently drop.
			thresholds: {
				statements: 99,
				branches: 95,
				functions: 100,
				lines: 100,
			},
		},
	},
	resolve: {
		alias: {
			obsidian: fileURLToPath(
				new URL('test/unit/__mocks__/obsidian.ts', import.meta.url),
			),
		},
	},
});

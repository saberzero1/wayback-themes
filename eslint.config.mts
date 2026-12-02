import obsidianmd from 'eslint-plugin-obsidianmd';
import globals from 'globals';
import { globalIgnores, defineConfig } from 'eslint/config';

export default defineConfig(
	globalIgnores([
		'node_modules',
		'dist',
		'coverage',
		'.obsidian-cache',
		'esbuild.config.mjs',
		'version-bump.mjs',
		'versions.json',
		'main.js',
		'package.json',
		'package-lock.json',
		'tsconfig.json',
		'wdio.conf.mts',
		'wdio.mobile.conf.mts',
		'wdio.android.conf.mts',
		'vitest.config.ts',
		'test',
		'test-vault',
	]),
	{
		languageOptions: {
			globals: {
				...globals.browser,
			},
			parserOptions: {
				projectService: {
					allowDefaultProject: ['eslint.config.mts', 'manifest.json'],
				},
				tsconfigRootDir: import.meta.dirname,
				extraFileExtensions: ['.json'],
			},
		},
	},
	...obsidianmd.configs.recommended,
	{
		rules: {
			'obsidianmd/ui/sentence-case': [
				'error',
				{
					acronyms: ['CSS', 'HTTP', 'URL'],
					brands: [
						'GitHub',
						'Obsidian',
						'Quartz Themes',
						'Wayback Themes',
						'jsDelivr',
					],
				},
			],
		},
	},
);

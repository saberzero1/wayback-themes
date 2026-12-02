import * as fs from 'node:fs';
import * as path from 'node:path';
import type {} from 'webdriverio';
import type {} from 'wdio-obsidian-service';

// End-to-end tests run the built plugin (npm run build:dev) inside a real
// Obsidian, downloaded and cached in .obsidian-cache. Network access to the
// archive is stubbed in each spec (see test/specs/helpers.ts), so the suite
// never depends on GitHub.
export const config: WebdriverIO.Config = {
	runner: 'local',
	framework: 'mocha',
	specs: ['./test/specs/**/*.e2e.ts'],
	maxInstances: 1,

	capabilities: [
		{
			browserName: 'obsidian',
			browserVersion: process.env.OBSIDIAN_VERSION ?? 'latest',
			'wdio:obsidianOptions': {
				installerVersion: 'earliest',
				plugins: ['.'],
				vault: 'test-vault',
			},
		},
	],

	services: ['obsidian'],
	reporters: ['obsidian'],
	cacheDir: path.resolve('.obsidian-cache'),

	mochaOpts: {
		ui: 'bdd',
		timeout: 60_000,
	},
	waitforInterval: 250,
	waitforTimeout: 5_000,
	logLevel: 'warn',
	injectGlobals: false,

	onPrepare() {
		const workspace = path.resolve('test-vault/.obsidian/workspace.json');
		fs.rmSync(workspace, { force: true });
	},
};

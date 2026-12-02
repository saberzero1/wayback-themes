import { config as desktop } from './wdio.conf.mts';

// The whole e2e suite again, plus the layout specs, in Obsidian's mobile UI
// at phone size (app.emulateMobile in the desktop app). This catches layout
// and mobile-only code paths, but not Capacitor platform differences.
export const config: WebdriverIO.Config = {
	...desktop,
	specs: ['./test/specs/*.e2e.ts', './test/specs/mobile/*.e2e.ts'],
	capabilities: [
		{
			browserName: 'obsidian',
			browserVersion: process.env.OBSIDIAN_VERSION ?? 'latest',
			'wdio:obsidianOptions': {
				installerVersion: 'earliest',
				plugins: ['.'],
				vault: 'test-vault',
				emulateMobile: true,
			},
			'goog:chromeOptions': {
				mobileEmulation: {
					deviceMetrics: { width: 390, height: 844, pixelRatio: 2 },
				},
			},
		},
	],
};

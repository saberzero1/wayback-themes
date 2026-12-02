import * as path from 'node:path';
import type {} from 'webdriverio';
import type {} from 'wdio-obsidian-service';
import { config as desktop } from './wdio.conf.mts';

// The e2e suite on the real Obsidian Android app (Capacitor, not the desktop
// app's mobile emulation), in the `obsidian_test` Android emulator. Run from
// `nix develop .#android` after `android-avd-setup`. Appium boots the
// emulator headless and installs Obsidian into it.
export const config: WebdriverIO.Config = {
	...desktop,
	specs: ['./test/specs/*.e2e.ts', './test/specs/mobile/*.e2e.ts'],
	maxInstances: 1,
	// The run that installs Obsidian can race its first launch (the service
	// attaches to the WebView while the app restarts). One retry absorbs it.
	specFileRetries: 1,
	// Creating a session can include a cold emulator boot and installing the
	// UiAutomator2 server, which takes longer than the 2-minute default.
	connectionRetryTimeout: 600_000,
	connectionRetryCount: 1,
	capabilities: [
		{
			browserName: 'obsidian',
			browserVersion: process.env.OBSIDIAN_VERSION ?? 'latest',
			platformName: 'Android',
			'appium:automationName': 'UiAutomator2',
			'appium:avd': 'obsidian_test',
			'appium:avdArgs':
				'-no-window -no-audio -no-boot-anim -gpu swiftshader_indirect -memory 4096',
			'appium:avdLaunchTimeout': 300_000,
			'appium:avdReadyTimeout': 300_000,
			'appium:uiautomator2ServerLaunchTimeout': 120_000,
			'appium:adbExecTimeout': 120_000,
			// The service resets Obsidian between specs when needed.
			'appium:noReset': true,
			'wdio:obsidianOptions': {
				plugins: ['.'],
				vault: 'test-vault',
			},
		},
	],
	services: [
		'obsidian',
		[
			'appium',
			{
				args: {
					allowInsecure: '*:chromedriver_autodownload,*:adb_shell',
				},
			},
		],
	],
	cacheDir: path.resolve('.obsidian-cache'),
	mochaOpts: { ui: 'bdd', timeout: 120_000 },
	waitforTimeout: 10_000,
};

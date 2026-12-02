import { afterEach } from 'vitest';
import { notices } from './__mocks__/obsidian';

afterEach(() => {
	notices.length = 0;
});

// Obsidian code uses `window` (e.g. window.crypto); under Node it's globalThis.
if (typeof globalThis.window === 'undefined') {
	Object.defineProperty(globalThis, 'window', {
		value: globalThis,
		writable: true,
	});
}

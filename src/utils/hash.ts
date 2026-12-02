/** Hex SHA-256 of the bytes, or null where Web Crypto is unavailable. */
export async function sha256Hex(data: ArrayBuffer): Promise<string | null> {
	const subtle = window.crypto?.subtle;
	if (!subtle) return null;
	const digest = await subtle.digest('SHA-256', data);
	return Array.from(new Uint8Array(digest), (b) =>
		b.toString(16).padStart(2, '0'),
	).join('');
}

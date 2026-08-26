import { describe, expect, it } from 'vitest';

import { createEditorialSourceTools } from './schema.js';

describe('editorial post type source tools', () => {
	it.each(['event', 'leisure', 'travel', 'gift-list'])('creates a strict versioned source for %s', (kind) => {
		const tools = createEditorialSourceTools(kind);
		const source = tools.parseSource({
			description: 'Seasonal editorial content.',
			kind,
			schemaVersion: 1,
			title: 'Christmas guide',
		});

		expect(source.kind).toBe(kind);
		expect(tools.derivePlainText(source)).toContain('Christmas guide');
		expect(JSON.parse(tools.serializeSource(source))).toEqual(source);
	});

	it('rejects fields that are not part of the editorial source contract', () => {
		const tools = createEditorialSourceTools('travel');
		expect(() =>
			tools.parseSource({
				description: 'Guide',
				kind: 'travel',
				schemaVersion: 1,
				title: 'Trip',
				unexpected: true,
			}),
		).toThrow();
	});
});

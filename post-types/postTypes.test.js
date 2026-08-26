import { describe, expect, it } from 'vitest';

import enabledPostTypes from '../post-types.config.js';

const expected = ['article', 'recipe', 'event', 'leisure', 'travel', 'gift-list'];

describe('enabled OMDN post types', () => {
	it('enables the configured first-party post types in navigation order', () => {
		expect(enabledPostTypes.map(({ id }) => id)).toEqual(expected);
	});

	it('keeps localized route segments unique within each language', () => {
		for (const locale of ['en', 'fr', 'pt']) {
			const segments = enabledPostTypes.map((postType) => postType.routeSegments[locale]);
			expect(new Set(segments).size).toBe(segments.length);
		}
	});
});

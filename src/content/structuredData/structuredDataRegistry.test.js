import { describe, expect, it } from 'vitest';

import { createPostStructuredData, supportsStructuredData } from './structuredDataRegistry';

const recipe = {
	cookMinutes: 20,
	description: 'A festive cake.',
	difficulty: 'easy',
	ingredients: [{ id: 'flour', name: 'flour' }],
	instructions: [{ id: 'mix', text: 'Mix.' }],
	kind: 'recipe',
	prepMinutes: 10,
	schemaVersion: 1,
	title: 'Christmas cake',
	yield: { quantity: 8, unit: 'slices' },
};

describe('structured-data registry', () => {
	it('selects the builder from the persisted post content type', () => {
		expect(createPostStructuredData('recipe', recipe, { author: 'Maria' })).toMatchObject({
			'@type': 'Recipe',
			author: { name: 'Maria' },
		});
		expect(supportsStructuredData('recipe')).toBe(true);
		expect(
			createPostStructuredData(
				'article',
				{ description: 'News', kind: 'article', schemaVersion: 1, title: 'Christmas news' },
				{ author: 'Maria' },
			),
		).toMatchObject({
			'@type': 'Article',
			author: { name: 'Maria' },
			headline: 'Christmas news',
		});
		expect(supportsStructuredData('article')).toBe(true);
		expect(
			createPostStructuredData(
				'travel',
				{ description: 'Christmas destinations', kind: 'travel', schemaVersion: 1, title: 'Christmas in Europe' },
				{ author: 'Maria' },
			),
		).toMatchObject({
			'@type': 'Article',
			author: { name: 'Maria' },
			headline: 'Christmas in Europe',
		});
		expect(supportsStructuredData('travel')).toBe(true);
	});

	it('rejects an unregistered content type', () => {
		expect(() => createPostStructuredData('unsupported', {}, {})).toThrow('Unsupported structured-data content type');
	});
});

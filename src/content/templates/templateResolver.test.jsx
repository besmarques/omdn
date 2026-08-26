import { describe, expect, it } from 'vitest';

import RecipeArchive from '#post-types/recipe/templates/Archive.jsx';
import RecipeSingle from '#post-types/recipe/templates/Single.jsx';
import DefaultPostArchive from './DefaultPostArchive.jsx';
import DefaultPostCard from './DefaultPostCard.jsx';
import DefaultPostSingle from './DefaultPostSingle.jsx';
import { resolvePostTypeTemplate } from './templateResolver.js';

describe('post type template resolver', () => {
	it('uses a post-type template when one is registered', () => {
		expect(resolvePostTypeTemplate('recipe', 'archive')).toBe(RecipeArchive);
		expect(resolvePostTypeTemplate('recipe', 'single')).toBe(RecipeSingle);
	});

	it('falls back to the core template when the post type does not register that view', () => {
		expect(resolvePostTypeTemplate('recipe', 'card')).toBe(DefaultPostCard);
		expect(resolvePostTypeTemplate('event', 'archive')).toBe(DefaultPostArchive);
		expect(resolvePostTypeTemplate('event', 'card')).toBe(DefaultPostCard);
		expect(resolvePostTypeTemplate('event', 'single')).toBe(DefaultPostSingle);
	});
});

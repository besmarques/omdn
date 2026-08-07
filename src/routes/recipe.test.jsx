import { RouterContextProvider } from 'react-router';

import { describe, expect, it, vi } from 'vitest';

import { applicationServicesContext } from '#framework/contexts';

import { headers, loader, meta } from './recipe';

function createContext(publicRecipes, languageOverrides = {}) {
	const context = new RouterContextProvider();

	context.set(applicationServicesContext, {
		contentLanguages: {
			resolvePublicLocale: vi.fn().mockResolvedValue({
				defaultLocale: 'pt',
				languages: [
					{
						active: true,
						label: 'Portuguese',
						locale: 'pt',
						nativeName: 'Português',
						routes: {
							article: 'artigos',
							recipe: 'receitas',
						},
					},
					{
						active: true,
						label: 'English',
						locale: 'en',
						nativeName: 'English',
						routes: {
							article: 'articles',
							recipe: 'recipes',
						},
					},
				],
				locale: 'pt',
				prefixed: false,
				...languageOverrides,
			}),
		},
		publicBaseUrl: 'https://example.com/base',
		publicRecipes,
	});

	return context;
}

const recipe = {
	author: {
		displayName: 'Recipe Author',
	},
	contentType: 'recipe',
	description: 'Christmas biscuits.',
	locale: 'pt',
	media: {
		featured: null,
		gallery: [],
	},
	publishedAt: '2026-08-05T00:00:00.000Z',
	seo: {
		description: null,
		title: null,
	},
	source: {
		cookMinutes: 12,
		description: 'Christmas biscuits.',
		difficulty: 'easy',
		ingredients: [
			{
				id: 'flour',
				name: 'flour',
			},
		],
		instructions: [
			{
				id: 'mix',
				text: 'Mix.',
			},
		],
		kind: 'recipe',
		prepMinutes: 10,
		schemaVersion: 1,
		title: 'Biscuits',
		yield: {
			quantity: 12,
			unit: 'biscuits',
		},
	},
	title: 'Biscuits',
};

describe('public recipe route', () => {
	it('loads canonical recipe data and creates SEO metadata', async () => {
		const getBySlug = vi.fn().mockResolvedValue({
			canonicalSlug: 'biscuits',
			redirect: false,
			recipe,
			translations: [
				{
					locale: 'pt',
					slug: 'biscuits',
				},
				{
					locale: 'en',
					slug: 'cookies',
				},
			],
		});

		const loaderData = await loader({
			context: createContext({
				getBySlug,
			}),
			params: {
				slug: 'biscuits',
			},
		});

		expect(getBySlug).toHaveBeenCalledWith(
			'biscuits',
			{
				locale: 'pt',
			},
		);

		expect(loaderData.canonicalUrl).toBe(
			'https://example.com/receitas/biscuits',
		);

		expect(meta({
			loaderData,
		})).toEqual(
			expect.arrayContaining([
				{
					title: 'Biscuits | O Melhor do Natal',
				},
				{
					tagName: 'link',
					rel: 'canonical',
					href: 'https://example.com/receitas/biscuits',
				},
				{
					tagName: 'link',
					rel: 'alternate',
					hrefLang: 'pt',
					href: 'https://example.com/receitas/biscuits',
				},
				{
					tagName: 'link',
					rel: 'alternate',
					hrefLang: 'en',
					href: 'https://example.com/en/recipes/cookies',
				},
				{
					property: 'og:url',
					content: 'https://example.com/receitas/biscuits',
				},
				expect.objectContaining({
					'script:ld+json': expect.objectContaining({
						'@type': 'Recipe',
						name: 'Biscuits',
					}),
				}),
			]),
		);

		expect(headers()).toEqual({
			'Cache-Control': 'public, max-age=0, must-revalidate',
		});
	});

	it('returns canonical redirects and not-found responses', async () => {
		const redirectCall = loader({
			context: createContext({
				getBySlug: vi.fn().mockResolvedValue({
					canonicalSlug: 'biscuits',
					redirect: true,
					recipe,
					translations: [],
				}),
			}),
			params: {
				slug: 'old-biscuits',
			},
		});

		const missingCall = loader({
			context: createContext({
				getBySlug: vi.fn().mockResolvedValue(null),
			}),
			params: {
				slug: 'missing',
			},
		});

		await expect(redirectCall).rejects.toSatisfy(
			(response) =>
				response.status === 301 &&
				response.headers.get('location') === '/receitas/biscuits',
		);

		await expect(missingCall).rejects.toMatchObject({
			init: {
				status: 404,
			},
		});
	});
});

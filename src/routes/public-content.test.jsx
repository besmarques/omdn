import { RouterContextProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { applicationServicesContext } from '#framework/contexts';
import { headers, loader, meta } from './public-content';

const languages = [
	{
		active: true,
		default: true,
		label: 'Portuguese',
		locale: 'pt',
		nativeName: 'Português',
		routes: { article: 'artigos', recipe: 'receitas' },
	},
	{
		active: true,
		default: false,
		label: 'English',
		locale: 'en',
		nativeName: 'English',
		routes: { article: 'articles', recipe: 'recipes' },
	},
];

function languageService() {
	return { getPublicConfig: vi.fn().mockResolvedValue({ defaultLocale: 'pt', languages }) };
}

function recipePost(overrides = {}) {
	return {
		author: { displayName: 'Recipe Author' },
		contentType: 'recipe',
		description: 'Christmas biscuits.',
		locale: 'pt',
		media: { featured: null, gallery: [] },
		presentation: {
			footer: 'standard',
			header: 'minimal',
			layout: 'full-width',
			regions: { sidebar: [] },
			template: 'recipe',
		},
		publishedAt: '2026-08-05T00:00:00.000Z',
		seo: { description: null, title: null },
		slug: 'biscuits',
		source: {
			cookMinutes: 12,
			description: 'Christmas biscuits.',
			difficulty: 'easy',
			ingredients: [{ id: 'flour', name: 'flour' }],
			instructions: [{ id: 'mix', text: 'Mix.' }],
			kind: 'recipe',
			prepMinutes: 10,
			schemaVersion: 1,
			title: 'Biscuits',
			yield: { quantity: 12, unit: 'biscuits' },
		},
		title: 'Biscuits',
		...overrides,
	};
}

function createContext({ recipeService = {}, articleService = {} } = {}) {
	const context = new RouterContextProvider();
	context.set(applicationServicesContext, {
		contentLanguages: languageService(),
		contentTypeSettings: { getArchiveSeo: vi.fn().mockResolvedValue(null) },
		publicBaseUrl: 'https://example.com',
		publicContent: {
			get: vi.fn((contentType) => (contentType === 'recipe' ? recipeService : contentType === 'article' ? articleService : null)),
		},
	});
	return context;
}

function archive() {
	return { items: [], locale: 'pt', page: 1, pageSize: 12, totalItems: 0, totalPages: 1 };
}

describe('modular public content resolver', () => {
	it('uses the translated route segment at the root for the default language', async () => {
		const listArchivePage = vi.fn().mockResolvedValue(archive());
		const result = await loader({
			context: createContext({ recipeService: { listArchivePage } }),
			request: new Request('https://example.com/receitas'),
		});

		expect(result).toMatchObject({ contentType: 'recipe', kind: 'archive' });
		expect(result.routeData.canonicalUrl).toBe('https://example.com/receitas');
		expect(listArchivePage).toHaveBeenCalledWith(1, { locale: 'pt' });
	});

	it('uses both the locale folder and translated route segment for other languages', async () => {
		const listArchivePage = vi.fn().mockResolvedValue({ ...archive(), locale: 'en' });
		const result = await loader({
			context: createContext({ recipeService: { listArchivePage } }),
			request: new Request('https://example.com/en/recipes'),
		});

		expect(result).toMatchObject({ contentType: 'recipe', kind: 'archive' });
		expect(result.routeData.canonicalUrl).toBe('https://example.com/en/recipes');
		expect(listArchivePage).toHaveBeenCalledWith(1, { locale: 'en' });
	});

	it('redirects noncanonical route words and default-language folders', async () => {
		const context = createContext({ recipeService: { listArchivePage: vi.fn() } });
		await expect(loader({ context, request: new Request('https://example.com/recipes') })).rejects.toSatisfy(
			(response) => response.status === 301 && response.headers.get('location') === '/receitas',
		);
		await expect(loader({ context, request: new Request('https://example.com/pt/recipes') })).rejects.toSatisfy(
			(response) => response.status === 301 && response.headers.get('location') === '/receitas',
		);
	});

	it('loads post-type detail data and builds structured metadata through the post-type registry', async () => {
		const getBySlug = vi.fn().mockResolvedValue({
			canonicalSlug: 'biscuits',
			post: recipePost(),
			redirect: false,
			translations: [
				{ locale: 'pt', slug: 'biscuits' },
				{ locale: 'en', slug: 'cookies' },
			],
		});
		const loaderData = await loader({
			context: createContext({ recipeService: { getBySlug } }),
			request: new Request('https://example.com/receitas/biscuits'),
		});

		expect(loaderData).toMatchObject({ contentType: 'recipe', kind: 'detail' });
		expect(getBySlug).toHaveBeenCalledWith('biscuits', { locale: 'pt' });
		expect(loaderData.routeData.canonicalUrl).toBe('https://example.com/receitas/biscuits');
		expect(meta({ loaderData })).toEqual(
			expect.arrayContaining([
				{ title: 'Biscuits | O Melhor do Natal' },
				{ tagName: 'link', rel: 'canonical', href: 'https://example.com/receitas/biscuits' },
				{ tagName: 'link', rel: 'alternate', hrefLang: 'en', href: 'https://example.com/en/recipes/cookies' },
				expect.objectContaining({ 'script:ld+json': expect.objectContaining({ '@type': 'Recipe', name: 'Biscuits' }) }),
			]),
		);
		expect(headers({ loaderData })).toEqual({ 'Cache-Control': 'public, max-age=0, must-revalidate' });
	});
});

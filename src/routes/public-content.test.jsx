import { RouterContextProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { applicationServicesContext } from '#framework/contexts';
import { loader } from './public-content';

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
	const config = { defaultLocale: 'pt', languages };
	return {
		getPublicConfig: vi.fn().mockResolvedValue(config),
		resolvePublicLocale: vi.fn(async (requestedLocale = null) => {
			const locale = requestedLocale || config.defaultLocale;
			const configured = languages.find((language) => language.locale === locale);
			if (!configured) return null;
			return {
				...config,
				locale,
				prefixed: locale !== config.defaultLocale,
				redirectToDefault: Boolean(requestedLocale) && locale === config.defaultLocale,
			};
		}),
	};
}

function createContext() {
	const context = new RouterContextProvider();
	const listArchivePage = vi.fn().mockResolvedValue({
		items: [],
		page: 1,
		pageSize: 12,
		totalItems: 0,
		totalPages: 1,
	});
	context.set(applicationServicesContext, {
		contentLanguages: languageService(),
		contentTypeSettings: { getArchiveSeo: vi.fn().mockResolvedValue(null) },
		publicArticles: { listArchivePage: vi.fn() },
		publicBaseUrl: 'https://example.com',
		publicRecipes: { listArchivePage },
	});
	return { context, listArchivePage };
}

describe('localized public content resolver', () => {
	it('uses the translated route segment at the root for the default language', async () => {
		const { context, listArchivePage } = createContext();
		const result = await loader({
			context,
			request: new Request('https://example.com/receitas'),
		});

		expect(result.kind).toBe('recipe-archive');
		expect(result.routeData.canonicalUrl).toBe('https://example.com/receitas');
		expect(listArchivePage).toHaveBeenCalledWith(1, { locale: 'pt' });
	});

	it('uses both the locale folder and translated route segment for other languages', async () => {
		const { context, listArchivePage } = createContext();
		const result = await loader({
			context,
			request: new Request('https://example.com/en/recipes'),
		});

		expect(result.kind).toBe('recipe-archive');
		expect(result.routeData.canonicalUrl).toBe('https://example.com/en/recipes');
		expect(listArchivePage).toHaveBeenCalledWith(1, { locale: 'en' });
	});

	it('redirects the old hardcoded route word to the localized canonical route', async () => {
		const { context } = createContext();
		const request = loader({
			context,
			request: new Request('https://example.com/recipes'),
		});

		await expect(request).rejects.toSatisfy(
			(response) => response.status === 301 && response.headers.get('location') === '/receitas',
		);
	});

	it('removes a default-language folder and fixes the route word in one redirect', async () => {
		const { context } = createContext();
		const request = loader({
			context,
			request: new Request('https://example.com/pt/recipes'),
		});

		await expect(request).rejects.toSatisfy(
			(response) => response.status === 301 && response.headers.get('location') === '/receitas',
		);
	});
});

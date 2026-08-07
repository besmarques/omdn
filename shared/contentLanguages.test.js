import { describe, expect, it } from 'vitest';

import {
	firstPathSegment,
	localizedContentTypePath,
	localizeContentPath,
	normalizeContentLocale,
	normalizeContentRouteSegment,
} from './contentLanguages';

const language = {
	defaultLocale: 'pt',
	languages: [
		{ locale: 'pt', routes: { article: 'artigos', recipe: 'receitas' } },
		{ locale: 'en', routes: { article: 'articles', recipe: 'recipes' } },
		{ locale: 'fr', routes: { article: 'articles', recipe: 'recettes' } },
	],
	locale: 'pt',
};

describe('content language paths', () => {
	it('keeps the default language at the root', () => {
		expect(localizeContentPath('/example', 'pt', 'pt')).toBe('/example');
		expect(localizeContentPath('/', 'pt', 'pt')).toBe('/');
	});

	it('prefixes non-default languages', () => {
		expect(localizeContentPath('/example', 'en', 'pt')).toBe('/en/example');
		expect(localizeContentPath('/', 'fr', 'pt')).toBe('/fr/');
	});

	it('localizes content type route segments as well as locale folders', () => {
		expect(localizedContentTypePath(language, 'recipe', 'bolo-rei')).toBe('/receitas/bolo-rei');
		expect(localizedContentTypePath(language, 'article', 'natal')).toBe('/artigos/natal');
		expect(localizedContentTypePath(language, 'recipe', 'king-cake', 'en')).toBe('/en/recipes/king-cake');
		expect(localizedContentTypePath(language, 'recipe', 'galette', 'fr')).toBe('/fr/recettes/galette');
	});

	it('normalizes supported locale and route syntax', () => {
		expect(normalizeContentLocale(' PT-pt ')).toBe('pt-pt');
		expect(normalizeContentLocale('english')).toBeNull();
		expect(normalizeContentRouteSegment(' RECEITAS-DE-NATAL ')).toBe('receitas-de-natal');
		expect(normalizeContentRouteSegment('receitas especiais')).toBeNull();
	});

	it('reads the first URL segment', () => {
		expect(firstPathSegment('/pt/receitas/example')).toBe('pt');
		expect(firstPathSegment('/')).toBeNull();
	});
});

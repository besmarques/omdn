import { describe, expect, it, vi } from 'vitest';

import createContentLanguageService from './contentLanguageService';

function routes(article, recipe) {
	return { article, recipe };
}

function configuredLanguages() {
	return [
		{
			active: true,
			default: true,
			label: 'Portuguese',
			locale: 'pt',
			nativeName: 'Português',
			routes: routes('artigos', 'receitas'),
			sortOrder: 0,
		},
		{
			active: true,
			default: false,
			label: 'English',
			locale: 'en',
			nativeName: 'English',
			routes: routes('articles', 'recipes'),
			sortOrder: 1,
		},
		{
			active: false,
			default: false,
			label: 'French',
			locale: 'fr',
			nativeName: 'Français',
			routes: routes('articles', 'recettes'),
			sortOrder: 2,
		},
	];
}

describe('content language service', () => {
	it('resolves root URLs to the default language and active prefixes to themselves', async () => {
		const repository = { list: vi.fn().mockResolvedValue(configuredLanguages()) };
		const service = createContentLanguageService(repository);

		await expect(service.resolvePublicLocale()).resolves.toMatchObject({
			defaultLocale: 'pt',
			locale: 'pt',
			prefixed: false,
		});
		await expect(service.resolvePublicLocale('en')).resolves.toMatchObject({
			defaultLocale: 'pt',
			locale: 'en',
			prefixed: true,
			redirectToDefault: false,
		});
	});

	it('marks a prefixed default language for canonical redirect', async () => {
		const repository = { list: vi.fn().mockResolvedValue(configuredLanguages()) };
		const service = createContentLanguageService(repository);

		await expect(service.resolvePublicLocale('pt')).resolves.toMatchObject({
			locale: 'pt',
			redirectToDefault: true,
		});
	});

	it('does not resolve inactive languages publicly or for new content', async () => {
		const repository = { list: vi.fn().mockResolvedValue(configuredLanguages()) };
		const service = createContentLanguageService(repository);

		await expect(service.resolvePublicLocale('fr')).resolves.toBeNull();
		await expect(service.resolveCreationLocale('fr')).rejects.toThrow('not active');
	});

	it('requires the default language to stay active', async () => {
		const repository = { update: vi.fn() };
		const service = createContentLanguageService(repository);

		await expect(
			service.update(
				{
					defaultLocale: 'en',
					languages: [
						{ active: true, label: 'Portuguese', locale: 'pt', nativeName: 'Português', routes: routes('artigos', 'receitas') },
						{ active: false, label: 'English', locale: 'en', nativeName: 'English', routes: routes('articles', 'recipes') },
					],
				},
				7,
			),
		).rejects.toThrow('default language must be active');
		expect(repository.update).not.toHaveBeenCalled();
	});

	it('normalizes locale codes and route segments before persisting settings', async () => {
		const stored = configuredLanguages();
		const repository = {
			update: vi.fn().mockResolvedValue(stored),
		};
		const service = createContentLanguageService(repository);

		await service.update(
			{
				defaultLocale: 'PT',
				languages: [
					{ active: true, label: 'Portuguese', locale: 'PT', nativeName: 'Português', routes: routes(' ARTIGOS ', ' RECEITAS ') },
					{ active: true, label: 'English', locale: 'EN', nativeName: 'English', routes: routes('ARTICLES', 'RECIPES') },
				],
			},
			7,
		);

		expect(repository.update).toHaveBeenCalledWith(
			{
				defaultLocale: 'pt',
				languages: [
					{ active: true, label: 'Portuguese', locale: 'pt', nativeName: 'Português', routes: routes('artigos', 'receitas') },
					{ active: true, label: 'English', locale: 'en', nativeName: 'English', routes: routes('articles', 'recipes') },
				],
			},
			7,
		);
	});

	it('rejects duplicate route segments inside one language', async () => {
		const repository = { update: vi.fn() };
		const service = createContentLanguageService(repository);

		await expect(
			service.update(
				{
					defaultLocale: 'pt',
					languages: [{ active: true, label: 'Portuguese', locale: 'pt', nativeName: 'Português', routes: routes('conteudo', 'conteudo') }],
				},
				7,
			),
		).rejects.toThrow('must be unique');
	});
});

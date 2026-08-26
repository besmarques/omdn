import { describe, expect, it, vi } from 'vitest';

import { enabledPostTypes, getPostTypeRouteDefault } from '#shared/postTypes.js';
import createContentLanguageService from './contentLanguageService';

function routes(locale, overrides = {}) {
	return Object.fromEntries(
		enabledPostTypes.map((postType) => [
			postType.id,
			overrides[postType.id] ?? getPostTypeRouteDefault(postType, locale),
		]),
	);
}

function configuredLanguages() {
	return [
		{
			active: true,
			default: true,
			label: 'Portuguese',
			locale: 'pt',
			nativeName: 'Português',
			routes: routes('pt'),
			sortOrder: 0,
		},
		{
			active: true,
			default: false,
			label: 'English',
			locale: 'en',
			nativeName: 'English',
			routes: routes('en'),
			sortOrder: 1,
		},
		{
			active: false,
			default: false,
			label: 'French',
			locale: 'fr',
			nativeName: 'Français',
			routes: routes('fr'),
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
						{ active: true, label: 'Portuguese', locale: 'pt', nativeName: 'Português', routes: routes('pt') },
						{ active: false, label: 'English', locale: 'en', nativeName: 'English', routes: routes('en') },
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
		const portugueseRoutes = Object.fromEntries(Object.entries(routes('pt')).map(([contentType, segment]) => [contentType, ` ${segment.toUpperCase()} `]));
		const englishRoutes = Object.fromEntries(Object.entries(routes('en')).map(([contentType, segment]) => [contentType, segment.toUpperCase()]));

		await service.update(
			{
				defaultLocale: 'PT',
				languages: [
					{ active: true, label: 'Portuguese', locale: 'PT', nativeName: 'Português', routes: portugueseRoutes },
					{ active: true, label: 'English', locale: 'EN', nativeName: 'English', routes: englishRoutes },
				],
			},
			7,
		);

		expect(repository.update).toHaveBeenCalledWith(
			{
				defaultLocale: 'pt',
				languages: [
					{ active: true, label: 'Portuguese', locale: 'pt', nativeName: 'Português', routes: routes('pt') },
					{ active: true, label: 'English', locale: 'en', nativeName: 'English', routes: routes('en') },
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
					languages: [
						{
							active: true,
							label: 'Portuguese',
							locale: 'pt',
							nativeName: 'Português',
							routes: routes('pt', { article: 'conteudo', recipe: 'conteudo' }),
						},
					],
				},
				7,
			),
		).rejects.toThrow('must be unique');
	});
});

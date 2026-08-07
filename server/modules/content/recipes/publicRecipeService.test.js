import { describe, expect, it, vi } from 'vitest';

import createPublicRecipeService from './publicRecipeService';

const source = {
	cookMinutes: 15,
	description: 'A published Christmas recipe.',
	difficulty: 'easy',
	ingredients: [{ id: 'flour', name: 'flour', quantity: '200', unit: 'g' }],
	instructions: [{ id: 'mix', text: 'Mix the ingredients.' }],
	kind: 'recipe',
	prepMinutes: 10,
	schemaVersion: 1,
	title: 'Published recipe',
	yield: { quantity: 8, unit: 'servings' },
};

function createRow(overrides = {}) {
	return {
		content_type: 'recipe',
		locale: 'pt',
		translation_group_id: 5,
		id: 42,
		published_at: new Date('2026-08-05T00:00:00.000Z'),
		author_id: 7,
		author_display_name: 'Recipe Author',
		primary_category_id: 3,
		primary_category_name: 'Recipes',
		canonical_slug: 'published-recipe',
		title: source.title,
		excerpt: 'Short introduction',
		seo_title: 'Published recipe SEO',
		seo_description: 'Published recipe description',
		layout_key: 'sidebar',
		template_key: 'recipe',
		header_key: 'hero',
		footer_key: 'standard',
		region_config: JSON.stringify({ sidebar: [] }),
		source: JSON.stringify(source),
		source_schema_version: 1,
		render_version: 1,
		requested_slug_kind: 'canonical',
		translations: [{ id: 42, locale: 'pt', slug: 'published-recipe' }],
		...overrides,
	};
}

describe('public recipe service', () => {
	it('returns the validated published source and redirect information', async () => {
		const repository = {
			findBySlug: vi.fn().mockResolvedValue(createRow({ requested_slug_kind: 'redirect' })),
			list: vi.fn(),
		};
		const service = createPublicRecipeService(repository);

		await expect(service.getBySlug('old-published-recipe')).resolves.toMatchObject({
			canonicalSlug: 'published-recipe',
			redirect: true,
			translations: [{ locale: 'pt', slug: 'published-recipe' }],
			recipe: {
				contentType: 'recipe',
				locale: 'pt',
				source,
				title: 'Published recipe',
			},
		});
		expect(repository.findBySlug).toHaveBeenCalledWith('old-published-recipe', 'pt');
	});

	it('sanitizes stored rich descriptions again at the public read boundary', async () => {
		const repository = {
			findBySlug: vi.fn().mockResolvedValue(
				createRow({
					source: JSON.stringify({
						...source,
						descriptionHtml: '<p onclick="bad()"><strong>Safe</strong><script>bad()</script></p>',
					}),
				}),
			),
			list: vi.fn(),
		};

		await expect(createPublicRecipeService(repository).getBySlug('published-recipe')).resolves.toMatchObject({
			recipe: { source: { descriptionHtml: '<p><strong>Safe</strong></p>' } },
		});
	});

	it('rejects invalid slugs and invalid stored recipe sources', async () => {
		const repository = {
			findBySlug: vi.fn().mockResolvedValue(createRow({ source: '{}' })),
			list: vi.fn(),
		};
		const service = createPublicRecipeService(repository);

		await expect(service.getBySlug('../private')).rejects.toThrow('Invalid recipe slug');
		await expect(service.getBySlug('published-recipe')).rejects.toThrow();
	});

	it('uses one extra row to create a stable keyset cursor', async () => {
		const repository = {
			findBySlug: vi.fn(),
			list: vi
				.fn()
				.mockResolvedValue([
					createRow(),
					createRow({ id: 41, canonical_slug: 'second-recipe', published_at: new Date('2026-08-04T00:00:00.000Z') }),
				]),
		};
		const service = createPublicRecipeService(repository);

		await expect(service.list({ limit: 1 })).resolves.toMatchObject({
			items: [{ id: 42, slug: 'published-recipe' }],
			nextCursor: {
				id: 42,
				publishedAt: '2026-08-05T00:00:00.000Z',
			},
		});
		expect(repository.list).toHaveBeenCalledWith({ cursor: null, limit: 2, locale: 'pt' });
	});

	it('normalizes and validates an incoming cursor', async () => {
		const repository = {
			findBySlug: vi.fn(),
			list: vi.fn().mockResolvedValue([]),
		};
		const service = createPublicRecipeService(repository);

		await service.list({ cursor: { id: 42, publishedAt: '2026-08-05T00:00:00.000Z' }, limit: 10 });

		expect(repository.list).toHaveBeenCalledWith({
			cursor: {
				id: 42,
				publishedAt: new Date('2026-08-05T00:00:00.000Z'),
			},
			limit: 11,
			locale: 'pt',
		});
		await expect(service.list({ limit: 51 })).rejects.toThrow('Recipe page size');
		await expect(service.list({ cursor: { id: 0, publishedAt: 'invalid' } })).rejects.toThrow('Invalid recipe cursor');
	});

	it('returns stable numbered archive pages with totals', async () => {
		const repository = {
			count: vi.fn().mockResolvedValue(13),
			findBySlug: vi.fn(),
			list: vi.fn(),
			listPage: vi.fn().mockResolvedValue([createRow({ id: 30, canonical_slug: 'page-two-recipe' })]),
		};
		const service = createPublicRecipeService(repository);

		await expect(service.listArchivePage(2)).resolves.toMatchObject({
			items: [{ id: 30, slug: 'page-two-recipe' }],
			locale: 'pt',
			page: 2,
			pageSize: 12,
			totalItems: 13,
			totalPages: 2,
		});
		expect(repository.count).toHaveBeenCalledWith('pt');
		expect(repository.listPage).toHaveBeenCalledWith({ limit: 12, locale: 'pt', offset: 12 });
		await expect(service.listArchivePage(3)).resolves.toBeNull();
		expect(repository.listPage).toHaveBeenCalledTimes(1);
		await expect(service.listArchivePage(0)).rejects.toThrow('Invalid recipe archive page');
	});

	it('represents an empty archive as its first and only page', async () => {
		const repository = {
			count: vi.fn().mockResolvedValue(0),
			findBySlug: vi.fn(),
			list: vi.fn(),
			listPage: vi.fn().mockResolvedValue([]),
		};

		await expect(createPublicRecipeService(repository).listArchivePage()).resolves.toEqual({
			items: [],
			locale: 'pt',
			page: 1,
			pageSize: 12,
			totalItems: 0,
			totalPages: 1,
		});
	});

	it('uses the configured active locale', async () => {
		const repository = {
			findBySlug: vi.fn().mockResolvedValue(createRow({ locale: 'en' })),
			list: vi.fn(),
		};
		const languages = {
			resolvePublicLocale: vi.fn().mockResolvedValue({ locale: 'en' }),
		};
		const service = createPublicRecipeService(repository, { languages });

		await service.getBySlug('published-recipe', { locale: 'en' });
		expect(languages.resolvePublicLocale).toHaveBeenCalledWith('en');
		expect(repository.findBySlug).toHaveBeenCalledWith('published-recipe', 'en');
	});
});

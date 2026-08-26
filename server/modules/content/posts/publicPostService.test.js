import { describe, expect, it, vi } from 'vitest';

import createPublicPostService from './publicPostService.js';

const source = {
	description: 'A published post.',
	kind: 'test',
	schemaVersion: 1,
	title: 'Published post',
};

function parseSource(value) {
	if (!value || value.kind !== 'test' || value.schemaVersion !== 1 || !value.title || !value.description) {
		throw new TypeError('Invalid test post source');
	}
	return value;
}

function createRow(overrides = {}) {
	return {
		author_display_name: 'Post Author',
		author_id: 7,
		canonical_slug: 'published-post',
		content_type: 'test',
		excerpt: 'Short introduction',
		footer_key: 'standard',
		header_key: 'hero',
		id: 42,
		layout_key: 'sidebar',
		locale: 'pt',
		media: [],
		primary_category_id: null,
		primary_category_name: null,
		published_at: new Date('2026-08-05T00:00:00.000Z'),
		region_config: JSON.stringify({ sidebar: [] }),
		render_version: 1,
		requested_slug_kind: 'canonical',
		seo_description: 'Published post description',
		seo_title: 'Published post SEO',
		source: JSON.stringify(source),
		source_schema_version: 1,
		template_key: 'test',
		title: source.title,
		translation_group_id: 5,
		translations: [{ id: 42, locale: 'pt', slug: 'published-post' }],
		...overrides,
	};
}

function createService(repository, options = {}) {
	return createPublicPostService(repository, { parseSource, ...options });
}

describe('public post service', () => {
	it('returns validated published content and redirect information', async () => {
		const repository = {
			findBySlug: vi.fn().mockResolvedValue(createRow({ requested_slug_kind: 'redirect' })),
			list: vi.fn(),
		};
		const service = createService(repository);

		await expect(service.getBySlug('old-published-post')).resolves.toMatchObject({
			canonicalSlug: 'published-post',
			post: { contentType: 'test', locale: 'pt', source, title: 'Published post' },
			redirect: true,
			translations: [{ locale: 'pt', slug: 'published-post' }],
		});
		expect(repository.findBySlug).toHaveBeenCalledWith('old-published-post', 'pt');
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

		await expect(createService(repository).getBySlug('published-post')).resolves.toMatchObject({
			post: { source: { descriptionHtml: '<p><strong>Safe</strong></p>' } },
		});
	});

	it('rejects invalid slugs and invalid stored sources', async () => {
		const repository = {
			findBySlug: vi.fn().mockResolvedValue(createRow({ source: '{}' })),
			list: vi.fn(),
		};
		const service = createService(repository);

		await expect(service.getBySlug('../private')).rejects.toThrow('Invalid post slug');
		await expect(service.getBySlug('published-post')).rejects.toThrow('Invalid test post source');
	});

	it('uses one extra row to create a stable keyset cursor', async () => {
		const repository = {
			findBySlug: vi.fn(),
			list: vi.fn().mockResolvedValue([
				createRow(),
				createRow({ id: 41, canonical_slug: 'second-post', published_at: new Date('2026-08-04T00:00:00.000Z') }),
			]),
		};
		const service = createService(repository);

		await expect(service.list({ limit: 1 })).resolves.toMatchObject({
			items: [{ id: 42, slug: 'published-post' }],
			nextCursor: { id: 42, publishedAt: '2026-08-05T00:00:00.000Z' },
		});
		expect(repository.list).toHaveBeenCalledWith({ cursor: null, limit: 2, locale: 'pt' });
	});

	it('normalizes and validates incoming list options', async () => {
		const repository = { findBySlug: vi.fn(), list: vi.fn().mockResolvedValue([]) };
		const service = createService(repository);

		await service.list({ cursor: { id: 42, publishedAt: '2026-08-05T00:00:00.000Z' }, limit: 10 });
		expect(repository.list).toHaveBeenCalledWith({
			cursor: { id: 42, publishedAt: new Date('2026-08-05T00:00:00.000Z') },
			limit: 11,
			locale: 'pt',
		});
		await expect(service.list({ limit: 51 })).rejects.toThrow('Post page size');
		await expect(service.list({ cursor: { id: 0, publishedAt: 'invalid' } })).rejects.toThrow('Invalid post cursor');
	});

	it('returns stable numbered archive pages with totals', async () => {
		const repository = {
			count: vi.fn().mockResolvedValue(13),
			findBySlug: vi.fn(),
			list: vi.fn(),
			listPage: vi.fn().mockResolvedValue([createRow({ id: 30, canonical_slug: 'page-two-post' })]),
		};
		const service = createService(repository);

		await expect(service.listArchivePage(2)).resolves.toMatchObject({
			items: [{ id: 30, slug: 'page-two-post' }],
			locale: 'pt',
			page: 2,
			pageSize: 12,
			totalItems: 13,
			totalPages: 2,
		});
		expect(repository.count).toHaveBeenCalledWith('pt');
		expect(repository.listPage).toHaveBeenCalledWith({ limit: 12, locale: 'pt', offset: 12 });
		await expect(service.listArchivePage(3)).resolves.toBeNull();
		await expect(service.listArchivePage(0)).rejects.toThrow('Invalid post archive page');
	});

	it('uses the configured active locale', async () => {
		const repository = {
			findBySlug: vi.fn().mockResolvedValue(createRow({ locale: 'en' })),
			list: vi.fn(),
		};
		const languages = { resolvePublicLocale: vi.fn().mockResolvedValue({ locale: 'en' }) };
		const service = createService(repository, { languages });

		await service.getBySlug('published-post', { locale: 'en' });
		expect(languages.resolvePublicLocale).toHaveBeenCalledWith('en');
		expect(repository.findBySlug).toHaveBeenCalledWith('published-post', 'en');
	});
});

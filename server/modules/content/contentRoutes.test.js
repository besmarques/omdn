import express from 'express';
import request from 'supertest';

import { describe, expect, it, vi } from 'vitest';

import createContentRoutes from './contentRoutes.js';

function createApp(recipeService) {
	const app = express();
	const fallbackService = { getBySlug: vi.fn(), list: vi.fn(), listArchivePage: vi.fn() };
	const publicContent = { get: vi.fn((contentType) => (contentType === 'recipe' ? recipeService : fallbackService)) };
	app.use('/api', createContentRoutes({ publicContent }));
	return app;
}

describe('public content routes', () => {
	it('registers enabled post-type detail routes and historical redirects', async () => {
		const recipeService = {
			getBySlug: vi
				.fn()
				.mockResolvedValueOnce({ canonicalSlug: 'biscuits', post: { id: 1, title: 'Biscuits' }, redirect: false })
				.mockResolvedValueOnce({ canonicalSlug: 'biscuits', post: { id: 1 }, redirect: true }),
			list: vi.fn(),
			listArchivePage: vi.fn(),
		};
		const app = createApp(recipeService);
		const canonical = await request(app).get('/api/recipes/biscuits');
		const historical = await request(app).get('/api/recipes/old-biscuits').redirects(0);

		expect(canonical.status).toBe(200);
		expect(canonical.body).toEqual({ status: true, data: { id: 1, title: 'Biscuits' } });
		expect(historical.status).toBe(301);
		expect(historical.headers.location).toBe('/api/recipes/biscuits');
		expect(recipeService.getBySlug).toHaveBeenCalledWith('biscuits', { locale: undefined });
	});

	it('uses locale folders and generic list/archive handlers', async () => {
		const recipeService = {
			getBySlug: vi.fn().mockResolvedValue({ canonicalSlug: 'king-cake', post: { id: 2 }, redirect: false }),
			list: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
			listArchivePage: vi.fn().mockResolvedValue({ items: [], page: 2, totalPages: 3 }),
		};
		const app = createApp(recipeService);

		expect((await request(app).get('/api/en/recipes/king-cake')).status).toBe(200);
		expect((await request(app).get('/api/recipes?limit=1')).status).toBe(200);
		expect((await request(app).get('/api/recipes/archive?page=2')).status).toBe(200);
		expect(recipeService.getBySlug).toHaveBeenCalledWith('king-cake', { locale: 'en' });
		expect(recipeService.list).toHaveBeenCalledWith({ cursor: null, limit: 1, locale: undefined });
		expect(recipeService.listArchivePage).toHaveBeenCalledWith(2, { locale: undefined });
	});
});

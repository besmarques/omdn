import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/api/authApi', () => ({ requestApi: vi.fn() }));

import { requestApi } from '@/api/authApi';
import { getRecipe, getRecipeArchivePage } from './publicApi.js';

describe('recipe API', () => {
	beforeEach(() => vi.clearAllMocks());

	it('uses root API paths for the default language', async () => {
		requestApi
			.mockResolvedValueOnce({ ok: true, body: { data: { slug: 'bolo-rei' } } })
			.mockResolvedValueOnce({ ok: true, body: { data: { items: [], page: 2 } } });

		const language = { defaultLocale: 'pt', locale: 'pt' };
		await expect(getRecipe('bolo-rei', language)).resolves.toEqual({ slug: 'bolo-rei' });
		await expect(getRecipeArchivePage(2, language)).resolves.toEqual({ items: [], page: 2 });
		expect(requestApi).toHaveBeenNthCalledWith(1, '/api/recipes/bolo-rei');
		expect(requestApi).toHaveBeenNthCalledWith(2, '/api/recipes/archive?page=2');
	});

	it('uses language folders for non-default languages', async () => {
		requestApi
			.mockResolvedValueOnce({ ok: true, body: { data: { slug: 'king-cake' } } })
			.mockResolvedValueOnce({ ok: true, body: { data: { items: [], page: 2 } } });

		const language = { defaultLocale: 'pt', locale: 'en' };
		await getRecipe('king-cake', language);
		await getRecipeArchivePage(2, language);

		expect(requestApi).toHaveBeenNthCalledWith(1, '/api/en/recipes/king-cake');
		expect(requestApi).toHaveBeenNthCalledWith(2, '/api/en/recipes/archive?page=2');
	});

	it('keeps unlocalized calls backward compatible', async () => {
		requestApi
			.mockResolvedValueOnce({ ok: true, body: { data: { slug: 'bolo-rei' } } })
			.mockResolvedValueOnce({ ok: true, body: { data: { items: [], page: 2 } } });

		await getRecipe('bolo-rei');
		await getRecipeArchivePage(2);
		expect(requestApi).toHaveBeenNthCalledWith(1, '/api/recipes/bolo-rei');
		expect(requestApi).toHaveBeenNthCalledWith(2, '/api/recipes/archive?page=2');
	});

	it('rejects failed or malformed responses', async () => {
		requestApi.mockResolvedValueOnce({ ok: false, body: { message: 'Missing' } });
		await expect(getRecipe('missing')).rejects.toThrow('Missing');

		requestApi.mockResolvedValueOnce({ ok: true, body: {} });
		await expect(getRecipeArchivePage(1)).rejects.toThrow('invalid recipe data');
	});
});

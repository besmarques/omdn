import { describe, expect, it, vi } from 'vitest';

import {
	createRecipeMutationOptions,
	recipeArchiveQueryOptions,
	recipeDetailQueryOptions,
	recipeQueryKeys,
} from './recipeQueries';

describe('recipe queries', () => {
	const language = {
		defaultLocale: 'pt',
		locale: 'en',
	};

	it('builds stable, targeted archive and detail keys', () => {
		expect(recipeQueryKeys.archive(language, 2)).toEqual([
			'recipes',
			'archive',
			{
				defaultLocale: 'pt',
				locale: 'en',
				page: 2,
			},
		]);

		expect(recipeQueryKeys.detail(language, 'biscuits')).toEqual([
			'recipes',
			'detail',
			{
				defaultLocale: 'pt',
				locale: 'en',
			},
			'biscuits',
		]);

		expect(recipeArchiveQueryOptions(language, 2).queryKey).toEqual(
			recipeQueryKeys.archive(language, 2),
		);

		expect(recipeDetailQueryOptions(language, 'biscuits').queryKey).toEqual(
			recipeQueryKeys.detail(language, 'biscuits'),
		);
	});

	it('uses a measured public-content stale window', () => {
		expect(recipeArchiveQueryOptions(language, 1).staleTime).toBe(60_000);
		expect(recipeDetailQueryOptions(language, 'biscuits').staleTime).toBe(60_000);
	});

	it('invalidates only the recipe prefix after publishing', async () => {
		const queryClient = {
			invalidateQueries: vi.fn().mockResolvedValue(undefined),
		};

		const options = createRecipeMutationOptions(queryClient);

		await options.onSuccess({
			ok: true,
			body: {
				data: {
					publication: 'publish',
				},
			},
		});

		expect(queryClient.invalidateQueries).toHaveBeenCalledWith({
			queryKey: recipeQueryKeys.all,
		});

		queryClient.invalidateQueries.mockClear();

		expect(
			options.onSuccess({
				ok: true,
				body: {
					data: {
						publication: 'draft',
					},
				},
			}),
		).toBeUndefined();

		expect(queryClient.invalidateQueries).not.toHaveBeenCalled();
	});
});

import { keepPreviousData, queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { createRecipe } from '../../../api/adminRecipeApi';
import { getRecipe, getRecipeArchivePage } from '../../../api/recipeApi';

function languageKey(language) {
	return {
		defaultLocale: language?.defaultLocale ?? null,
		locale: language?.locale ?? null,
	};
}

export const recipeQueryKeys = Object.freeze({
	all: Object.freeze(['recipes']),
	archive: (language, page) => ['recipes', 'archive', { ...languageKey(language), page }],
	detail: (language, slug) => ['recipes', 'detail', languageKey(language), slug],
});

export function recipeArchiveQueryOptions(language, page) {
	return queryOptions({
		placeholderData: keepPreviousData,
		queryKey: recipeQueryKeys.archive(language, page),
		queryFn: () => getRecipeArchivePage(page, language),
		staleTime: 60_000,
	});
}

export function recipeDetailQueryOptions(language, slug) {
	return queryOptions({
		queryKey: recipeQueryKeys.detail(language, slug),
		queryFn: () => getRecipe(slug, language),
		staleTime: 60_000,
	});
}

export function useRecipeArchive(language, page, initialData) {
	return useQuery({ ...recipeArchiveQueryOptions(language, page), initialData });
}

export function useRecipe(language, slug, initialData) {
	return useQuery({ ...recipeDetailQueryOptions(language, slug), initialData });
}

export function createRecipeMutationOptions(queryClient) {
	return {
		mutationFn: createRecipe,
		onSuccess: (result) =>
			result.ok && result.body?.data?.publication === 'publish'
				? queryClient.invalidateQueries({ queryKey: recipeQueryKeys.all })
				: undefined,
	};
}

export function useCreateRecipeMutation() {
	const queryClient = useQueryClient();
	return useMutation(createRecipeMutationOptions(queryClient));
}

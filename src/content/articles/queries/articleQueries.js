import { keepPreviousData, queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createArticle } from '../../../api/adminArticleApi';
import { getArticle, getArticleArchivePage } from '../../../api/articleApi';

function languageKey(language) {
	return {
		defaultLocale: language?.defaultLocale ?? null,
		locale: language?.locale ?? null,
	};
}

export const articleQueryKeys = Object.freeze({
	all: Object.freeze(['articles']),
	archive: (language, page) => ['articles', 'archive', { ...languageKey(language), page }],
	detail: (language, slug) => ['articles', 'detail', languageKey(language), slug],
});
export function useArticleArchive(language, page, initialData) {
	return useQuery({
		...queryOptions({
			placeholderData: keepPreviousData,
			queryKey: articleQueryKeys.archive(language, page),
			queryFn: () => getArticleArchivePage(page, language),
			staleTime: 60_000,
		}),
		initialData,
	});
}
export function useArticle(language, slug, initialData) {
	return useQuery({
		queryKey: articleQueryKeys.detail(language, slug),
		queryFn: () => getArticle(slug, language),
		staleTime: 60_000,
		initialData,
	});
}
export function useCreateArticleMutation() {
	const client = useQueryClient();
	return useMutation({
		mutationFn: createArticle,
		onSuccess: (result) =>
			result.ok && result.body?.data?.publication === 'publish'
				? client.invalidateQueries({ queryKey: articleQueryKeys.all })
				: undefined,
	});
}

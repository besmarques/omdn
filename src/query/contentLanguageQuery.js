import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getContentLanguages, updateContentLanguages } from '../api/contentLanguageApi';

export const contentLanguageQueryKey = Object.freeze(['admin', 'content-languages']);

export function useContentLanguages() {
	return useQuery({
		meta: { private: true },
		queryKey: contentLanguageQueryKey,
		queryFn: async () => {
			const result = await getContentLanguages();
			if (!result.ok) throw new Error(result.body?.message ?? 'Unable to load content languages');
			return result.body.data;
		},
	});
}

export function useUpdateContentLanguages() {
	const client = useQueryClient();
	return useMutation({
		mutationFn: updateContentLanguages,
		onSuccess: (result) => {
			if (result.ok) client.setQueryData(contentLanguageQueryKey, result.body.data);
		},
	});
}

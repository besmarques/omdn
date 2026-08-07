import {
	useMutation,
	useQuery,
	useQueryClient,
} from '@tanstack/react-query';

import {
	bulkDeleteMedia,
	deleteMedia,
	getMedia,
	getMediaSettings,
	replaceMediaImage,
	updateMediaMetadata,
	updateMediaSettings,
	uploadMedia,
} from '../api/mediaApi';

export const mediaKey = ['admin', 'media'];
export const mediaSettingsKey = ['admin', 'media', 'settings'];

function useMediaQuery(key, request, fallback, options = {}) {
	return useQuery({
		meta: { private: true },
		queryKey: key,
		queryFn: async () => {
			const result = await request();
			if (!result.ok) throw new Error(result.body?.message ?? fallback);
			return result.body.data;
		},
		...options,
	});
}

export function useMedia(options = {}) {
	return useMediaQuery(mediaKey, getMedia, 'Unable to load media', options);
}

export function useMediaSettings(options = {}) {
	return useMediaQuery(mediaSettingsKey, getMediaSettings, 'Unable to load media settings', options);
}

function useMediaMutation(mutationFn) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn,
		onSuccess: (result) =>
			result.ok ? queryClient.invalidateQueries({ queryKey: mediaKey }) : undefined,
	});
}

export function useUploadMedia() {
	return useMediaMutation(uploadMedia);
}

export function useReplaceMediaImage() {
	return useMediaMutation(replaceMediaImage);
}

export function useUpdateMediaMetadata() {
	return useMediaMutation(updateMediaMetadata);
}

export function useDeleteMedia() {
	return useMediaMutation(deleteMedia);
}

export function useBulkDeleteMedia() {
	return useMediaMutation(bulkDeleteMedia);
}

export function useUpdateMediaSettings() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: updateMediaSettings,
		onSuccess: (result) =>
			result.ok ? queryClient.invalidateQueries({ queryKey: mediaSettingsKey }) : undefined,
	});
}


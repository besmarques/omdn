import {
	useMutation,
	useQuery,
	useQueryClient,
} from '@tanstack/react-query';

import {
	getPlatformSettings,
	updatePlatformSettings,
} from '../api/platformSettingsApi';

export const platformSettingsQueryKey = Object.freeze([
	'admin',
	'settings',
	'platform',
]);

export function usePlatformSettings(options = {}) {
	return useQuery({
		meta: {
			private: true,
		},
		queryKey: platformSettingsQueryKey,
		queryFn: async () => {
			const result = await getPlatformSettings();

			if (!result.ok) {
				throw new Error(
					result.body?.message ??
						'Unable to load platform settings',
				);
			}

			return result.body.data;
		},
		staleTime: Number.POSITIVE_INFINITY,
		...options,
	});
}

export function useUpdatePlatformSettings() {
	const queryClient = useQueryClient();

	return useMutation({
		mutationFn: updatePlatformSettings,

		onSuccess: (result) => {
			if (!result.ok) {
				return;
			}

			queryClient.setQueryData(
				platformSettingsQueryKey,
				result.body.data,
			);
		},
	});
}

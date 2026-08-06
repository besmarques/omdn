import {
	useMutation,
	useQuery,
	useQueryClient,
} from '@tanstack/react-query';

import {
	createAdminRole,
	createAdminUser,
	getAdminRoles,
	getAdminUsers,
	updateAdminRole,
	updateAdminUser,
} from '../api/adminAccessApi';

export const adminUsersKey = ['admin', 'users'];
export const adminRolesKey = ['admin', 'roles'];

function createDirectoryQuery(
	queryKey,
	queryFn,
	fallback,
	options = {},
) {
	return useQuery({
		...options,
		meta: {
			private: true,
			...options.meta,
		},
		queryFn: async () => {
			const result = await queryFn();

			if (!result.ok) {
				throw new Error(
					result.body?.message ?? fallback,
				);
			}

			return result.body.data;
		},
		queryKey,
		staleTime: 60_000,
	});
}

export function useAdminUsers(options = {}) {
	return createDirectoryQuery(
		adminUsersKey,
		getAdminUsers,
		'Unable to load users',
		options,
	);
}

export function useAdminRoles(options = {}) {
	return createDirectoryQuery(
		adminRolesKey,
		getAdminRoles,
		'Unable to load roles',
		options,
	);
}

function useDirectoryMutation(mutationFn, queryKey) {
	const queryClient = useQueryClient();

	return useMutation({
		mutationFn,
		onSuccess: (result) => {
			if (result.ok) {
				queryClient.setQueryData(
					queryKey,
					result.body.data,
				);
			}
		},
	});
}

export function useCreateAdminUser() {
	return useDirectoryMutation(
		createAdminUser,
		adminUsersKey,
	);
}

export function useUpdateAdminUser() {
	return useDirectoryMutation(
		updateAdminUser,
		adminUsersKey,
	);
}

export function useCreateAdminRole() {
	return useDirectoryMutation(
		createAdminRole,
		adminRolesKey,
	);
}

export function useUpdateAdminRole() {
	return useDirectoryMutation(
		updateAdminRole,
		adminRolesKey,
	);
}

import {
	queryOptions,
	useMutation,
	useQuery,
	useQueryClient,
} from '@tanstack/react-query';

import {
	getCurrentAccount,
	updateCurrentAccountProfile,
} from '../api/authApi';

const supportedBackofficeLocales = new Set([
	'en',
	'pt',
]);

export const currentAccountQueryKey = Object.freeze([
	'account',
	'current',
]);

export const unauthenticatedAccount = Object.freeze({
	authenticated: false,
	backofficeLocale: 'en',
});

export function normalizeCurrentAccount(account) {
	if (
		!account?.user ||
		!Array.isArray(account.roles) ||
		!Array.isArray(account.permissions)
	) {
		throw new Error(
			'The server returned an invalid current account',
		);
	}

	const backofficeLocale =
		supportedBackofficeLocales.has(
			account.backofficeLocale,
		)
			? account.backofficeLocale
			: 'en';

	return Object.freeze({
		authenticated: true,
		backofficeLocale,
		permissions: Object.freeze([
			...account.permissions,
		]),
		roles: Object.freeze([...account.roles]),
		user: Object.freeze({
			...account.user,
			displayName:
				account.user.displayName ??
				account.user.display_name,
		}),
	});
}

async function fetchCurrentAccount() {
	const result = await getCurrentAccount();

	if (result.status === 401) {
		return unauthenticatedAccount;
	}

	if (!result.ok) {
		throw new Error(
			result.body?.message ??
				'Unable to load the current account',
		);
	}

	return normalizeCurrentAccount(result.body?.data);
}

export function currentAccountQueryOptions() {
	return queryOptions({
		meta: {
			private: true,
		},
		queryKey: currentAccountQueryKey,
		queryFn: fetchCurrentAccount,
		staleTime: Number.POSITIVE_INFINITY,
	});
}

export function useCurrentAccount(options = {}) {
	return useQuery({
		...currentAccountQueryOptions(),
		...options,
	});
}

export function useUpdateCurrentAccountProfile() {
	const queryClient = useQueryClient();

	return useMutation({
		mutationFn: updateCurrentAccountProfile,

		onSuccess(result) {
			if (!result.ok) {
				return;
			}

			queryClient.setQueryData(
				currentAccountQueryKey,
				normalizeCurrentAccount(
					result.body?.data,
				),
			);
		},
	});
}

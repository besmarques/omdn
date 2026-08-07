import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
	getNotifications,
	markAllNotificationsRead,
	markNotification,
} from '../api/notificationApi';

export const notificationsQueryKey = Object.freeze(['notifications']);

export function useNotifications(options = {}) {
	return useQuery({
		meta: { private: true },
		queryKey: notificationsQueryKey,
		queryFn: async () => {
			const result = await getNotifications();
			if (!result.ok) throw new Error(result.body?.message ?? 'Unable to load notifications');
			return result.body.data;
		},
		refetchInterval: (query) => {
			const items = query.state.data?.items ?? [];
			const active = items.some((item) => ['pending', 'processing', 'retrying'].includes(item.metadata?.status));
			return active ? 3000 : 15000;
		},
		refetchIntervalInBackground: false,
		...options,
	});
}

export function useMarkNotification() {
	const client = useQueryClient();
	return useMutation({
		mutationFn: markNotification,
		onSuccess: (result) => (result.ok ? client.invalidateQueries({ queryKey: notificationsQueryKey }) : undefined),
	});
}

export function useMarkAllNotificationsRead() {
	const client = useQueryClient();
	return useMutation({
		mutationFn: markAllNotificationsRead,
		onSuccess: (result) => (result.ok ? client.invalidateQueries({ queryKey: notificationsQueryKey }) : undefined),
	});
}

import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { Link } from 'react-router';
import useHydrated from '../hooks/useHydrated';
import { useMarkAllNotificationsRead, useMarkNotification, useNotifications } from '../query/notificationQuery';

const NotificationContext = createContext(null);
const guestDismissedKey = 'omdn.dismissed-public-notifications';

function readGuestDismissed() {
	if (typeof window === 'undefined') return new Set();
	try {
		const value = JSON.parse(window.localStorage.getItem(guestDismissedKey) ?? '[]');
		return new Set(Array.isArray(value) ? value.map(Number) : []);
	} catch {
		return new Set();
	}
}

function severityClass(severity) {
	if (severity === 'error') return 'border-destructive/50 bg-destructive/10';
	if (severity === 'warning') return 'border-amber-500/50 bg-amber-500/10';
	if (severity === 'success') return 'border-emerald-500/50 bg-emerald-500/10';
	return 'border-border bg-background';
}

function NotificationViewport({ items, dismiss }) {
	const visible = items.filter((item) => !item.readAt).slice(0, 3);
	if (visible.length === 0) return null;

	return (
		<div className="pointer-events-none fixed bottom-4 right-4 z-[120] grid w-[min(24rem,calc(100vw-2rem))] gap-3" aria-live="polite">
			{visible.map((item) => (
				<section className={`pointer-events-auto rounded-lg border p-4 shadow-lg ${severityClass(item.severity)}`} key={item.id}>
					<div className="flex items-start justify-between gap-3">
						<div className="grid gap-1">
							<strong>{item.title}</strong>
							<p className="text-sm text-muted-foreground">{item.message}</p>
						</div>
						{item.dismissible && (
							<button className="text-sm text-muted-foreground hover:text-foreground" type="button" onClick={() => dismiss(item)}>
								Dismiss
							</button>
						)}
					</div>
					{item.actionUrl && (
						<Link className="mt-2 inline-block text-sm font-medium underline" to={item.actionUrl}>
							Open
						</Link>
					)}
				</section>
			))}
		</div>
	);
}

// eslint-disable-next-line react-refresh/only-export-components
export function useNotificationCenterOptional() {
	return useContext(NotificationContext);
}

// eslint-disable-next-line react-refresh/only-export-components
export function useNotificationCenter() {
	const value = useNotificationCenterOptional();
	if (!value) throw new Error('useNotificationCenter must be used inside NotificationProvider');
	return value;
}

export default function NotificationProvider({ children }) {
	const hydrated = useHydrated();
	const query = useNotifications({ enabled: hydrated });
	const markMutation = useMarkNotification();
	const markAllMutation = useMarkAllNotificationsRead();
	const [guestDismissed, setGuestDismissed] = useState(() => readGuestDismissed());
	const authenticated = Boolean(query.data?.authenticated);
	const rawItems = query.data?.items ?? [];
	const items = authenticated ? rawItems : rawItems.filter((item) => !guestDismissed.has(item.id));

	const dismiss = useCallback(
		async (item) => {
			if (authenticated) {
				await markMutation.mutateAsync({ dismissed: true, id: item.id });
				return;
			}
			setGuestDismissed((current) => {
				const next = new Set(current);
				next.add(item.id);
				window.localStorage.setItem(guestDismissedKey, JSON.stringify([...next]));
				return next;
			});
		},
		[authenticated, markMutation],
	);

	const markRead = useCallback(
		(item) => (authenticated && !item.readAt ? markMutation.mutateAsync({ id: item.id, read: true }) : Promise.resolve()),
		[authenticated, markMutation],
	);

	const markAllRead = useCallback(
		() => (authenticated ? markAllMutation.mutateAsync() : Promise.resolve()),
		[authenticated, markAllMutation],
	);

	const value = useMemo(
		() => ({
			authenticated,
			dismiss,
			items,
			markAllRead,
			markRead,
			refresh: query.refetch,
			unreadCount: items.filter((item) => !item.readAt).length,
		}),
		[authenticated, dismiss, items, markAllRead, markRead, query.refetch],
	);

	return (
		<NotificationContext.Provider value={value}>
			{children}
			<NotificationViewport dismiss={dismiss} items={items} />
		</NotificationContext.Provider>
	);
}

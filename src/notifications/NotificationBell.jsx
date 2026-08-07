import { useState } from 'react';
import { BellIcon } from 'lucide-react';
import { Link } from 'react-router';
import { useNotificationCenterOptional } from './NotificationProvider';

export default function NotificationBell() {
	const center = useNotificationCenterOptional();
	const [open, setOpen] = useState(false);
	if (!center) return null;
	const { dismiss, items, markAllRead, unreadCount } = center;

	async function toggle() {
		const next = !open;
		setOpen(next);
		if (next && unreadCount > 0) await markAllRead();
	}

	return (
		<div className="relative">
			<button
				className="relative grid size-8 place-items-center rounded-md hover:bg-background/10"
				type="button"
				aria-label="Notifications"
				aria-expanded={open}
				onClick={toggle}
			>
				<BellIcon className="size-4" aria-hidden="true" />
				{unreadCount > 0 && (
					<span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-destructive px-1 text-center text-[10px] leading-4 text-destructive-foreground">
						{unreadCount > 99 ? '99+' : unreadCount}
					</span>
				)}
			</button>

			{open && (
				<div className="absolute right-0 top-10 z-[130] w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-lg border bg-background text-foreground shadow-xl">
					<div className="border-b px-4 py-3 font-semibold">Notifications</div>
					<div className="max-h-[70vh] overflow-y-auto">
						{items.length === 0 && <p className="px-4 py-6 text-sm text-muted-foreground">No notifications.</p>}
						{items.map((item) => (
							<div className="grid gap-1 border-b px-4 py-3 last:border-b-0" key={item.id}>
								<div className="flex items-start justify-between gap-3">
									<strong className="text-sm">{item.title}</strong>
									{item.dismissible && (
										<button className="text-xs text-muted-foreground hover:text-foreground" type="button" onClick={() => dismiss(item)}>
											Dismiss
										</button>
									)}
								</div>
								<p className="text-sm text-muted-foreground">{item.message}</p>
								{item.metadata?.total > 0 && ['pending', 'processing', 'retrying'].includes(item.metadata?.status) && (
									<div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
										<div
											className="h-full bg-primary transition-[width]"
											style={{ width: `${Math.min(100, (Number(item.metadata.processed ?? 0) / Number(item.metadata.total)) * 100)}%` }}
										/>
									</div>
								)}
								{item.actionUrl && (
									<Link className="text-xs font-medium underline" to={item.actionUrl} onClick={() => setOpen(false)}>
										Open
									</Link>
								)}
							</div>
						))}
					</div>
				</div>
			)}
		</div>
	);
}

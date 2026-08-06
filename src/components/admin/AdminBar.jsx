import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
	Link,
	useLocation,
	useNavigate,
} from 'react-router';

import { logout } from '../../api/authApi';
import {
	currentAccountQueryKey,
	unauthenticatedAccount,
} from '../../query/currentAccountQuery';

export default function AdminBar({ account }) {
	const location = useLocation();
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const [message, setMessage] = useState('');
	const [submitting, setSubmitting] =
		useState(false);

	if (!account?.authenticated) {
		return null;
	}

	const insideAdmin =
		location.pathname.startsWith('/admin');

	async function handleLogout() {
		setMessage('');
		setSubmitting(true);

		try {
			const result = await logout();

			if (!result.ok) {
				setMessage(
					result.body?.message ??
						'Logout failed',
				);
				return;
			}

			queryClient.removeQueries({
				predicate: (query) =>
					query.meta?.private === true,
			});

			queryClient.setQueryData(
				currentAccountQueryKey,
				unauthenticatedAccount,
			);

			navigate('/omdn-admin', {
				replace: true,
			});
		} catch (error) {
			setMessage(
				error.message ||
					'Unable to contact the server',
			);
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<>
			<header className="sticky top-0 z-50 flex min-h-10 items-center justify-between border-b bg-foreground px-4 text-sm text-background">
				<nav
					aria-label="Administration toolbar"
					className="flex items-center gap-4"
				>
					<Link
						className="font-semibold"
						to="/admin"
					>
						O Melhor do Natal
					</Link>

					<Link to={insideAdmin ? '/' : '/admin'}>
						{insideAdmin
							? 'View website'
							: 'Dashboard'}
					</Link>
				</nav>

				<div className="flex items-center gap-4">
					<Link to="/admin/profile">
						{account.user.displayName ||
							account.user.email}
					</Link>

					<button
						disabled={submitting}
						type="button"
						onClick={handleLogout}
					>
						{submitting
							? 'Logging out…'
							: 'Logout'}
					</button>
				</div>
			</header>

			{message && (
				<p
					className="border-b bg-destructive px-4 py-2 text-sm text-destructive-foreground"
					role="alert"
				>
					{message}
				</p>
			)}
		</>
	);
}

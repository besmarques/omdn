import { data, Outlet } from 'react-router';

import AdminBar from '../components/admin/AdminBar';
import SiteHeader from '../components/SiteHeader';
import {
	normalizeCurrentAccount,
	unauthenticatedAccount,
	useCurrentAccount,
} from '../query/currentAccountQuery';

import { principalContext } from '#framework/contexts';

export function headers({ loaderHeaders }) {
	return loaderHeaders;
}

export function loader({ context }) {
	const principal = context.get(principalContext);

	return data(
		{ principal },
		{
			headers: {
				'Cache-Control': principal.authenticated
					? 'private, no-store'
					: 'public, max-age=0, must-revalidate',
				Vary: 'Cookie',
			},
		},
	);
}

export default function PublicLayout({ loaderData }) {
	const initialAccount = loaderData.principal.authenticated
		? normalizeCurrentAccount(loaderData.principal)
		: unauthenticatedAccount;

	const { data: account } = useCurrentAccount({
		initialData: () => initialAccount,
	});

	return (
		<>
			<AdminBar account={account} />
			<SiteHeader />
			<Outlet />
		</>
	);
}

import { data, Outlet } from 'react-router';

import AdminBar from '../components/admin/AdminBar';
import SiteHeader from '../components/SiteHeader';
import {
	normalizeCurrentAccount,
	unauthenticatedAccount,
	useCurrentAccount,
} from '../query/currentAccountQuery';
import { firstPathSegment } from '#shared/contentLanguages.js';
import { applicationServicesContext, principalContext } from '#framework/contexts';

export function headers({ loaderHeaders }) {
	return loaderHeaders;
}

export async function loader({ context, request }) {
	const principal = context.get(principalContext);
	const { contentLanguages } = context.get(applicationServicesContext);
	const config = await contentLanguages.getPublicConfig();
	const firstSegment = firstPathSegment(new URL(request.url).pathname);
	const matched = config.languages.find((language) => language.locale === firstSegment);
	const locale = matched?.locale ?? config.defaultLocale;

	return data(
		{ language: { ...config, locale }, principal },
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
	const { data: account } = useCurrentAccount({ initialData: () => initialAccount });

	return (
		<>
			<AdminBar account={account} />
			<SiteHeader language={loaderData.language} />
			<Outlet />
		</>
	);
}

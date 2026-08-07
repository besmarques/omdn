import { isRouteErrorResponse, Links, Meta, Outlet, Scripts, ScrollRestoration, useRouteError } from 'react-router';

import NotificationProvider from './notifications/NotificationProvider';
import ServerStateProvider from './query/ServerStateProvider';

import './index.css';
import { firstPathSegment } from '#shared/contentLanguages.js';
import { applicationServicesContext, principalContext } from '#framework/contexts';

export async function loader({ context, request }) {
	const principal = context.get(principalContext);
	const pathname = new URL(request.url).pathname;
	const privateDocument = /^(?:\/admin(?:\/|$)|\/account(?:\/|$)|\/omdn-admin$|\/omdn-register$|\/verify-email$)/u.test(pathname);
	if (privateDocument) return { documentLocale: principal.backofficeLocale ?? 'en' };
	const { contentLanguages } = context.get(applicationServicesContext);
	const config = await contentLanguages.getPublicConfig();
	const segment = firstPathSegment(pathname);
	const matched = config.languages.find((language) => language.locale === segment);
	return { documentLocale: matched?.locale ?? config.defaultLocale };
}

export function links() {
	return [{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }];
}

export function meta() {
	return [{ title: 'omdn' }];
}

export default function Root({ loaderData }) {
	return (
		<html lang={loaderData?.documentLocale ?? 'en'}>
			<head>
				<meta charSet="UTF-8" />
				<meta name="viewport" content="width=device-width, initial-scale=1.0" />
				<Meta />
				<Links />
			</head>
			<body>
				<ServerStateProvider>
					<NotificationProvider>
						<Outlet />
					</NotificationProvider>
				</ServerStateProvider>
				<ScrollRestoration />
				<Scripts />
			</body>
		</html>
	);
}

export function ErrorBoundary() {
	const error = useRouteError();
	const notFound = isRouteErrorResponse(error) && error.status === 404;
	return <ErrorDocument notFound={notFound} />;
}

export function ErrorDocument({ notFound }) {
	return (
		<html lang="en">
			<head>
				<meta charSet="UTF-8" />
				<meta name="viewport" content="width=device-width, initial-scale=1.0" />
				<title>{notFound ? 'Page not found' : 'Unexpected error'}</title>
				<link rel="icon" type="image/svg+xml" href="/favicon.svg" />
			</head>
			<body>
				<main>
					<h1>{notFound ? 'Page not found' : 'Something went wrong'}</h1>
					{!notFound && <p>Please try again later.</p>}
				</main>
			</body>
		</html>
	);
}

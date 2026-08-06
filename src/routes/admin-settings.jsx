import { redirect } from 'react-router';

import AdminPlatformSettingsPage from '../pages/AdminPlatformSettingsPage';

import {
	applicationServicesContext,
	principalContext,
} from '#framework/contexts';

export async function loader({ context }) {
	const principal = context.get(principalContext);

	if (
		!principal.permissions.includes(
			'settings.manage',
		)
	) {
		throw redirect('/admin');
	}

	const { platformSettings } = context.get(
		applicationServicesContext,
	);

	return {
		settings:
			await platformSettings.getSettings(),
	};
}

export default function AdminSettingsRoute({
	loaderData,
}) {
	return (
		<AdminPlatformSettingsPage
			initialSettings={loaderData.settings}
		/>
	);
}

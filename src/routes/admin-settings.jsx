import { redirect } from 'react-router';

import { principalContext } from '#framework/contexts';

export function loader({ context }) {
	const { permissions } = context.get(
		principalContext,
	);

	if (permissions.includes('settings.manage')) {
		throw redirect('/admin/settings/languages');
	}

	if (permissions.includes('users.manage')) {
		throw redirect('/admin/settings/users');
	}

	if (permissions.includes('roles.manage')) {
		throw redirect('/admin/settings/roles');
	}

	throw redirect('/admin');
}

export default function AdminSettingsRedirect() {
	return null;
}

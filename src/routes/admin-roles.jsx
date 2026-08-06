import { redirect } from 'react-router';

import AdminRolesPage from '../pages/AdminRolesPage';

import {
	applicationServicesContext,
	principalContext,
} from '#framework/contexts';

export async function loader({ context }) {
	const principal = context.get(principalContext);

	if (!principal.permissions.includes('roles.manage')) {
		throw redirect('/admin');
	}

	const { adminAccess } = context.get(
		applicationServicesContext,
	);

	return {
		directory: await adminAccess.listRoles(),
	};
}

export default function AdminRolesRoute({ loaderData }) {
	return (
		<AdminRolesPage
			initialDirectory={loaderData.directory}
		/>
	);
}

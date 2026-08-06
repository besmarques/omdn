import { redirect } from 'react-router';

import AdminUsersPage from '../pages/AdminUsersPage';

import {
	applicationServicesContext,
	principalContext,
} from '#framework/contexts';

export async function loader({ context }) {
	const principal = context.get(principalContext);

	if (!principal.permissions.includes('users.manage')) {
		throw redirect('/admin');
	}

	const { adminAccess } = context.get(
		applicationServicesContext,
	);

	return {
		currentUserId: Number(principal.user.id),
		directory: await adminAccess.listUsers(),
	};
}

export default function AdminUsersRoute({ loaderData }) {
	return (
		<AdminUsersPage
			currentUserId={loaderData.currentUserId}
			initialDirectory={loaderData.directory}
		/>
	);
}

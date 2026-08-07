import { redirect } from 'react-router';

import AdminMediaPage from '../pages/AdminMediaPage';

import {
	applicationServicesContext,
	principalContext,
} from '#framework/contexts';

const mediaPermissions = [
	'posts.create',
	'posts.edit_own',
	'posts.edit_all',
	'settings.manage',
];

export async function loader({ context }) {
	const principal = context.get(principalContext);
	const canUseMedia = principal.permissions.some((permission) =>
		mediaPermissions.includes(permission),
	);

	if (!canUseMedia) {
		throw redirect('/admin');
	}

	const { media } = context.get(applicationServicesContext);

	return {
		canManageMedia: principal.permissions.includes('settings.manage'),
		media: await media.list(),
	};
}

export default function AdminMediaRoute({ loaderData }) {
	return (
		<AdminMediaPage
			canManageMedia={loaderData.canManageMedia}
			initialMedia={loaderData.media}
		/>
	);
}

import { redirect, useParams } from 'react-router';

import { getPostTypeByAdminSegment } from '#shared/postTypes.js';
import AdminPostEditPage from '../pages/AdminPostEditPage';
import { principalContext } from '#framework/contexts';

export function loader({ context, params }) {
	if (!getPostTypeByAdminSegment(params.postType) || !/^[1-9][0-9]*$/u.test(params.id)) throw redirect('/admin');
	const permissions = context.get(principalContext).permissions;
	if (!permissions.some((permission) => ['posts.edit_own', 'posts.edit_all'].includes(permission))) throw redirect('/admin');
	return null;
}

export default function AdminPostEditRoute() {
	const params = useParams();
	const manifest = getPostTypeByAdminSegment(params.postType);
	return <AdminPostEditPage contentType={manifest.id} id={Number(params.id)} />;
}

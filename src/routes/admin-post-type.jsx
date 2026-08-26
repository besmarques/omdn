import { redirect, useParams } from 'react-router';

import { getPostTypeByAdminSegment } from '#shared/postTypes.js';
import AdminContentTypePage from '../pages/AdminContentTypePage';
import { principalContext } from '#framework/contexts';

export function loader({ context, params }) {
	if (!getPostTypeByAdminSegment(params.postType)) throw redirect('/admin');
	const permissions = context.get(principalContext).permissions;
	if (!permissions.some((permission) => ['posts.edit_own', 'posts.edit_all', 'posts.review_all'].includes(permission))) {
		throw redirect('/admin');
	}
	return null;
}

export default function AdminPostTypeRoute() {
	const { postType } = useParams();
	return <AdminContentTypePage manifest={getPostTypeByAdminSegment(postType)} />;
}

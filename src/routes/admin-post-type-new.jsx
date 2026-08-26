import { redirect, useParams } from 'react-router';

import { getAdminPostTypeByAdminSegment } from '#post-types/adminRegistry.js';
import { getPostTypeByAdminSegment } from '#shared/postTypes.js';
import { applicationServicesContext, principalContext } from '#framework/contexts';

export async function loader({ context, params }) {
	if (!getPostTypeByAdminSegment(params.postType)) throw redirect('/admin');
	const principal = context.get(principalContext);
	if (!principal.permissions.includes('posts.create')) throw redirect('/admin');
	const { contentLanguages } = context.get(applicationServicesContext);
	return {
		canPublish: principal.permissions.some((permission) => ['posts.publish_own', 'posts.publish_all'].includes(permission)),
		languageConfig: await contentLanguages.getPublicConfig(),
	};
}

export default function AdminPostTypeNewRoute({ loaderData }) {
	const { postType } = useParams();
	const definition = getAdminPostTypeByAdminSegment(postType);
	if (!definition) return null;
	const CreatePage = definition.admin.CreatePage;
	return <CreatePage canPublish={loaderData.canPublish} languageConfig={loaderData.languageConfig} />;
}

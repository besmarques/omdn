import { redirect } from 'react-router';
import AdminArticleCreatePage from '../pages/AdminArticleCreatePage';
import { applicationServicesContext, principalContext } from '#framework/contexts';

export async function loader({ context }) {
	const principal = context.get(principalContext);
	if (!principal.permissions.includes('posts.create')) throw redirect('/admin');
	const { contentLanguages } = context.get(applicationServicesContext);
	return {
		canPublish: principal.permissions.some((permission) => ['posts.publish_own', 'posts.publish_all'].includes(permission)),
		languageConfig: await contentLanguages.getPublicConfig(),
	};
}
export default function AdminArticleNewRoute({ loaderData }) {
	return <AdminArticleCreatePage canPublish={loaderData.canPublish} languageConfig={loaderData.languageConfig} />;
}

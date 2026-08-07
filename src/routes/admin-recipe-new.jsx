import { redirect } from 'react-router';

import AdminRecipeCreatePage from '../pages/AdminRecipeCreatePage';

import { applicationServicesContext, principalContext } from '#framework/contexts';

export async function loader({ context }) {
	const principal = context.get(principalContext);

	if (!principal.permissions.includes('posts.create')) {
		throw redirect('/admin');
	}

	const { contentLanguages } = context.get(applicationServicesContext);
	return {
		canPublish: principal.permissions.some((permission) => ['posts.publish_own', 'posts.publish_all'].includes(permission)),
		languageConfig: await contentLanguages.getPublicConfig(),
	};
}

export default function AdminRecipeNewRoute({ loaderData }) {
	return <AdminRecipeCreatePage canPublish={loaderData.canPublish} languageConfig={loaderData.languageConfig} />;
}

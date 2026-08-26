import { redirect, useParams } from 'react-router';

import { getPostTypeByAdminSegment, getPostTypeLabel } from '#shared/postTypes.js';
import AdminTaxonomyPage from '../pages/AdminTaxonomyPage';
import { principalContext } from '#framework/contexts';

const taxonomies = new Set(['categories', 'tags']);

export function loader({ context, params }) {
	if (!getPostTypeByAdminSegment(params.postType) || !taxonomies.has(params.taxonomy)) throw redirect('/admin');
	if (!context.get(principalContext).permissions.includes('posts.edit_all')) throw redirect('/admin');
	return null;
}

export default function AdminTaxonomyRoute() {
	const { postType, taxonomy } = useParams();
	const manifest = getPostTypeByAdminSegment(postType);
	return <AdminTaxonomyPage contentType={manifest.id} pluralLabel={getPostTypeLabel(manifest, 'en', 'plural')} taxonomy={taxonomy} />;
}

import enabledPostTypes from '../post-types.config.js';

const byId = new Map(enabledPostTypes.map((postType) => [postType.id, postType]));
const byAdminSegment = new Map(enabledPostTypes.map((postType) => [postType.adminSegment, postType]));
const byApiSegment = new Map(enabledPostTypes.map((postType) => [postType.apiSegment, postType]));

export function getPostTypeManifest(contentType) {
	return byId.get(contentType) ?? null;
}

export function getPostTypeByAdminSegment(segment) {
	return byAdminSegment.get(segment) ?? null;
}

export function getPostTypeByApiSegment(segment) {
	return byApiSegment.get(segment) ?? null;
}

export function getPostTypeLabel(postType, locale = 'en', key = 'plural') {
	return postType?.labels?.[locale]?.[key] ?? postType?.labels?.en?.[key] ?? postType?.id ?? '';
}

export function getPostTypeRouteDefault(postType, locale) {
	return postType?.routeSegments?.[locale] ?? postType?.defaultRouteSegment ?? postType?.id ?? null;
}

export { enabledPostTypes };

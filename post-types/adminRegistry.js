import enabledPostTypes from '../post-types.config.js';
import article from './article/admin.js';
import event from './event/admin.js';
import giftList from './gift-list/admin.js';
import leisure from './leisure/admin.js';
import recipe from './recipe/admin.js';
import travel from './travel/admin.js';

const availablePostTypes = Object.freeze({
	article,
	event,
	'gift-list': giftList,
	leisure,
	recipe,
	travel,
});

const enabledAdminPostTypes = Object.freeze(
	enabledPostTypes.map((manifest) => {
		const definition = availablePostTypes[manifest.id];
		if (!definition) throw new Error(`Missing admin integration for post type: ${manifest.id}`);
		return definition;
	}),
);
const byId = new Map(enabledAdminPostTypes.map((definition) => [definition.manifest.id, definition]));
const byAdminSegment = new Map(enabledAdminPostTypes.map((definition) => [definition.manifest.adminSegment, definition]));

export function getAdminPostType(contentType) {
	return byId.get(contentType) ?? null;
}

export function getAdminPostTypeByAdminSegment(segment) {
	return byAdminSegment.get(segment) ?? null;
}

export { enabledAdminPostTypes };

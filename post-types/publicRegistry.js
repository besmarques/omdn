import enabledPostTypes from '../post-types.config.js';
import article from './article/public.js';
import event from './event/public.js';
import giftList from './gift-list/public.js';
import leisure from './leisure/public.js';
import recipe from './recipe/public.js';
import travel from './travel/public.js';

const availablePostTypes = Object.freeze({
	article,
	event,
	'gift-list': giftList,
	leisure,
	recipe,
	travel,
});

const enabledPublicPostTypes = Object.freeze(
	enabledPostTypes.map((manifest) => {
		const definition = availablePostTypes[manifest.id];
		if (!definition) throw new Error(`Missing public integration for post type: ${manifest.id}`);
		return definition;
	}),
);
const byId = new Map(enabledPublicPostTypes.map((definition) => [definition.manifest.id, definition]));

export function getPublicPostType(contentType) {
	return byId.get(contentType) ?? null;
}

export { enabledPublicPostTypes };

import enabledPostTypes from '../post-types.config.js';
import article from './article/server/index.js';
import event from './event/server/index.js';
import giftList from './gift-list/server/index.js';
import leisure from './leisure/server/index.js';
import recipe from './recipe/server/index.js';
import travel from './travel/server/index.js';

const integrations = new Map([
	[article.manifest.id, article],
	[event.manifest.id, event],
	[giftList.manifest.id, giftList],
	[leisure.manifest.id, leisure],
	[recipe.manifest.id, recipe],
	[travel.manifest.id, travel],
]);

const enabledServerPostTypes = Object.freeze(
	enabledPostTypes.map((manifest) => {
		const definition = integrations.get(manifest.id);
		if (!definition) throw new Error(`Missing server integration for post type: ${manifest.id}`);
		return definition;
	}),
);

const byId = new Map(enabledServerPostTypes.map((definition) => [definition.manifest.id, definition]));

export function getServerPostType(contentType) {
	return byId.get(contentType) ?? null;
}

export { enabledServerPostTypes };

import article from './post-types/article/manifest.js';
import event from './post-types/event/manifest.js';
import giftList from './post-types/gift-list/manifest.js';
import leisure from './post-types/leisure/manifest.js';
import recipe from './post-types/recipe/manifest.js';
import travel from './post-types/travel/manifest.js';

/*
 * Post types are the only modular feature layer in OMDN.
 * Remove a definition from this list to disable that post type across
 * admin navigation, public routing, APIs, language route settings and seeds.
 */
const enabledPostTypes = Object.freeze([
	article,
	recipe,
	event,
	leisure,
	travel,
	giftList,
]);

export default enabledPostTypes;

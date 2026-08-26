import { getPublicPostType } from '#post-types/publicRegistry.js';
import DefaultPostArchive from './DefaultPostArchive.jsx';
import DefaultPostCard from './DefaultPostCard.jsx';
import DefaultPostSingle from './DefaultPostSingle.jsx';

const defaults = Object.freeze({
	archive: DefaultPostArchive,
	card: DefaultPostCard,
	single: DefaultPostSingle,
});

const definitionKeys = Object.freeze({
	archive: 'Archive',
	card: 'Card',
	single: 'Single',
});

export function resolvePostTypeTemplate(contentType, template) {
	const fallback = defaults[template];
	if (!fallback) throw new TypeError(`Unknown post type template: ${template}`);
	const definition = getPublicPostType(contentType);
	return definition?.public?.[definitionKeys[template]] ?? fallback;
}

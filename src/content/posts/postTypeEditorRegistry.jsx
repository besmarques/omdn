import { getAdminPostType } from '#post-types/adminRegistry.js';

export function getPostTypeEditorDefinition(contentType) {
	const definition = getAdminPostType(contentType);

	if (!definition) {
		throw new TypeError(`Unsupported post editor content type: ${contentType}`);
	}

	return Object.freeze({
		MainFields: definition.admin?.MainFields ?? null,
		SidebarFields: definition.admin?.SidebarFields ?? null,
	});
}

export function supportsPostTypeEditor(contentType) {
	return Boolean(getAdminPostType(contentType));
}

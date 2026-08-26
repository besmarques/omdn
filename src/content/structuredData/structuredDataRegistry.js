import { getPublicPostType } from '#post-types/publicRegistry.js';

export function createPostStructuredData(contentType, source, metadata) {
	const builder = getPublicPostType(contentType)?.public?.structuredData;
	if (!builder) throw new TypeError(`Unsupported structured-data content type: ${contentType}`);
	return builder(source, metadata);
}

export function supportsStructuredData(contentType) {
	return typeof getPublicPostType(contentType)?.public?.structuredData === 'function';
}

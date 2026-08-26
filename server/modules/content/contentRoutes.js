import express from 'express';

import createPublicPostController from '#server/modules/content/posts/publicPostController';
import { enabledServerPostTypes } from '#post-types/serverRegistry.js';
import { normalizeContentLocale } from '#shared/contentLanguages.js';
import { getPostTypeLabel } from '#shared/postTypes.js';

function validLocaleSegment(req, _res, next) {
	return normalizeContentLocale(req.params.locale) ? next() : next('route');
}

function registerPostTypeRoutes(router, prefix, definition, service, middleware = []) {
	const { manifest } = definition;
	const segment = manifest.apiSegment;
	const itemName = getPostTypeLabel(manifest, 'en', 'singular');
	const controller = createPublicPostController(service, {
		basePath: `/api/${segment}`,
		itemName,
	});

	router.get(`${prefix}/${segment}`, ...middleware, controller.list);
	router.get(`${prefix}/${segment}/archive`, ...middleware, controller.archive);
	router.get(`${prefix}/${segment}/:slug`, ...middleware, controller.getBySlug);
}

export default function createContentRoutes({ publicContent }) {
	const router = express.Router();
	if (!publicContent) return router;

	for (const definition of enabledServerPostTypes) {
		const service = publicContent.get(definition.manifest.id);
		if (!service) throw new Error(`Missing public service for post type: ${definition.manifest.id}`);
		registerPostTypeRoutes(router, '', definition, service);
		registerPostTypeRoutes(router, '/:locale', definition, service, [validLocaleSegment]);
	}

	return router;
}

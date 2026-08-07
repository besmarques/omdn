import express from 'express';

import { normalizeContentLocale } from '#shared/contentLanguages.js';
import createPublicRecipeController from '#server/modules/content/recipes/publicRecipeController';
import createPublicArticleController from '#server/modules/content/articles/publicArticleController';

function validLocaleSegment(req, _res, next) {
	return normalizeContentLocale(req.params.locale) ? next() : next('route');
}

function registerRoutes(router, prefix, articleController, recipeController, middleware = []) {
	router.get(`${prefix}/articles`, ...middleware, articleController.list);
	router.get(`${prefix}/articles/archive`, ...middleware, articleController.archive);
	router.get(`${prefix}/articles/:slug`, ...middleware, articleController.getBySlug);

	router.get(`${prefix}/recipes`, ...middleware, recipeController.list);
	router.get(`${prefix}/recipes/archive`, ...middleware, recipeController.archive);
	router.get(`${prefix}/recipes/:slug`, ...middleware, recipeController.getBySlug);
}

export default function createContentRoutes({ publicArticles, publicRecipes }) {
	const router = express.Router();
	const recipeController = createPublicRecipeController(publicRecipes);
	const articleController = createPublicArticleController(publicArticles);

	registerRoutes(router, '', articleController, recipeController);
	registerRoutes(router, '/:locale', articleController, recipeController, [validLocaleSegment]);

	return router;
}

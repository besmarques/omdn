import manifest from '../manifest.js';
import { parseRecipeArticleSource } from '../schema.js';
import createController from './createController.js';
import createRepository from './createRepository.js';
import { createRecipeSchema as createSchema } from './createSchema.js';
import createService from './createService.js';
import createPublicPostRepository from '#server/modules/content/posts/publicPostRepository';
import createPublicPostService from '#server/modules/content/posts/publicPostService';

export default Object.freeze({
	manifest,
	createSchema,
	createAdminController(db, { languages }) {
		return createController(createService(createRepository(db), { languages }));
	},
	createEditNormalizer({ languages }) {
		return createService(async (record) => record, { languages });
	},
	createPublicService(db, { languages }) {
		return createPublicPostService(createPublicPostRepository(db, { contentType: manifest.id }), {
			languages,
			parseSource: parseRecipeArticleSource,
		});
	},
});

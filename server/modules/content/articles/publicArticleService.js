import { parseArticleSource } from '#content/articles/articleSchema.js';
import createPublicPostService from '../recipes/publicRecipeService.js';

export default function createPublicArticleService(repository, { languages = null } = {}) {
	return createPublicPostService(repository, { languages, parseSource: parseArticleSource, resultKey: 'article' });
}

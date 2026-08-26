import createPostRepository from '#server/modules/admin/posts/createPostRepository';
import manifest from '../manifest.js';

export default function createArticleRepository(db) {
	return createPostRepository(db, {
		contentType: manifest.id,
		templateKey: manifest.presentation.templateKey,
	});
}

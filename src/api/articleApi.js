import { requestApi } from './authApi';
import contentApiPath from './contentApiPath';

function requireData(result, message) {
	if (!result.ok) throw new Error(result.body?.message ?? message);
	if (!result.body?.data) throw new Error('The server returned invalid article data');

	return result.body.data;
}

export async function getArticle(slug, language) {
	return requireData(
		await requestApi(
			contentApiPath(`/articles/${encodeURIComponent(slug)}`, language),
		),
		'Unable to load the article',
	);
}

export async function getArticleArchivePage(page, language) {
	return requireData(
		await requestApi(
			`${contentApiPath('/articles/archive', language)}?page=${encodeURIComponent(page)}`,
		),
		'Unable to load articles',
	);
}

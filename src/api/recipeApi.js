import { requestApi } from './authApi';
import contentApiPath from './contentApiPath';

function requireData(result, fallbackMessage) {
	if (!result.ok) throw new Error(result.body?.message ?? fallbackMessage);
	if (!result.body?.data) throw new Error('The server returned invalid recipe data');

	return result.body.data;
}

export async function getRecipe(slug, language) {
	const result = await requestApi(
		contentApiPath(`/recipes/${encodeURIComponent(slug)}`, language),
	);

	return requireData(result, 'Unable to load the recipe');
}

export async function getRecipeArchivePage(page, language) {
	const result = await requestApi(
		`${contentApiPath('/recipes/archive', language)}?page=${encodeURIComponent(page)}`,
	);

	return requireData(result, 'Unable to load recipes');
}

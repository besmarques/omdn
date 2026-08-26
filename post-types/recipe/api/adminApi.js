import { requestApi } from '@/api/authApi';

export function createRecipe(recipe) {
	return requestApi('/api/admin/recipes', {
		method: 'POST',
		body: JSON.stringify(recipe),
	});
}

import { requestApi } from './authApi';

export function getContentLanguages() {
	return requestApi('/api/admin/languages');
}

export function updateContentLanguages(settings) {
	return requestApi('/api/admin/languages', {
		method: 'PUT',
		body: JSON.stringify(settings),
	});
}

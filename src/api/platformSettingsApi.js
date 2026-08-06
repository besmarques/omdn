import { requestApi } from './authApi';

export function getPlatformSettings() {
	return requestApi('/api/admin/settings');
}

export function updatePlatformSettings(settings) {
	return requestApi('/api/admin/settings', {
		body: JSON.stringify(settings),
		method: 'PUT',
	});
}

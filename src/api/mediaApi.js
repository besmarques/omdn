import { requestApi } from './authApi';

export const getMedia = () => requestApi('/api/admin/media');
export const getMediaSettings = () => requestApi('/api/admin/media/settings');
export const uploadMedia = (form) => requestApi('/api/admin/media', { body: form, method: 'POST' });
export const replaceMediaImage = ({ id, form }) =>
	requestApi(`/api/admin/media/${id}/image`, { body: form, method: 'PUT' });
export const updateMediaMetadata = ({ id, ...metadata }) =>
	requestApi(`/api/admin/media/${id}`, { body: JSON.stringify(metadata), method: 'PUT' });
export const deleteMedia = (id) => requestApi(`/api/admin/media/${id}`, { method: 'DELETE' });
export const bulkDeleteMedia = (ids) =>
	requestApi('/api/admin/media/bulk-delete', { body: JSON.stringify({ ids }), method: 'POST' });
export const updateMediaSettings = (settings) =>
	requestApi('/api/admin/media/settings', { body: JSON.stringify(settings), method: 'PUT' });


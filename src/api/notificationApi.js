import { requestApi } from './authApi';

export const getNotifications = () => requestApi('/api/notifications');
export const markNotification = ({ id, ...state }) =>
	requestApi(`/api/notifications/${id}`, {
		body: JSON.stringify(state),
		method: 'PATCH',
	});
export const markAllNotificationsRead = () =>
	requestApi('/api/notifications/read-all', { method: 'POST' });

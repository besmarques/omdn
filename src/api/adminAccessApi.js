import { requestApi } from './authApi';

export const getAdminUsers = () =>
	requestApi('/api/admin/users');

export const createAdminUser = (user) =>
	requestApi('/api/admin/users', {
		body: JSON.stringify(user),
		method: 'POST',
	});

export const updateAdminUser = ({ id, ...user }) =>
	requestApi(`/api/admin/users/${id}`, {
		body: JSON.stringify(user),
		method: 'PUT',
	});

export const getAdminRoles = () =>
	requestApi('/api/admin/roles');

export const createAdminRole = (role) =>
	requestApi('/api/admin/roles', {
		body: JSON.stringify(role),
		method: 'POST',
	});

export const updateAdminRole = ({ id, ...role }) =>
	requestApi(`/api/admin/roles/${id}`, {
		body: JSON.stringify(role),
		method: 'PUT',
	});

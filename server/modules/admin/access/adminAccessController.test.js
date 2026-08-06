import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

import createAdminAccessController from '#server/modules/admin/access/adminAccessController';

function createApp(service) {
	const app = express();
	const controller = createAdminAccessController(service);

	app.use(express.json());
	app.use((req, _res, next) => {
		req.auth = {
			user: { id: 7 },
		};
		next();
	});

	app.get('/users', controller.listUsers);
	app.post('/users', controller.createUser);
	app.put('/users/:id', controller.updateUser);
	app.get('/roles', controller.listRoles);
	app.post('/roles', controller.createRole);
	app.put('/roles/:id', controller.updateRole);

	return app;
}

describe('admin access controller', () => {
	it('returns the real user directory', async () => {
		const directory = {
			roles: [],
			users: [{ id: 1 }],
		};

		const service = {
			listUsers: vi.fn().mockResolvedValue(directory),
		};

		const response = await request(createApp(service)).get('/users');

		expect(response.status).toBe(200);
		expect(response.body).toEqual({
			data: directory,
			status: true,
		});
	});

	it('validates user creation before hashing or writing', async () => {
		const service = {
			createUser: vi.fn(),
		};

		const response = await request(createApp(service))
			.post('/users')
			.send({
				displayName: 'A',
				email: 'invalid',
				password: 'short',
				roleIds: [],
				status: 'active',
			});

		expect(response.status).toBe(400);
		expect(service.createUser).not.toHaveBeenCalled();
	});

	it('passes the authenticated actor to user updates', async () => {
		const directory = { roles: [], users: [] };
		const service = {
			updateUser: vi.fn().mockResolvedValue(directory),
		};

		const response = await request(createApp(service))
			.put('/users/12')
			.send({
				displayName: 'Updated User',
				roleIds: [2],
				status: 'blocked',
			});

		expect(response.status).toBe(200);
		expect(service.updateUser).toHaveBeenCalledWith(
			12,
			{
				displayName: 'Updated User',
				roleIds: [2],
				status: 'blocked',
			},
			7,
		);
	});

	it('rejects an invalid role slug', async () => {
		const service = {
			createRole: vi.fn(),
		};

		const response = await request(createApp(service))
			.post('/roles')
			.send({
				label: 'Content Editor',
				permissionIds: [],
				slug: 'Content Editor',
			});

		expect(response.status).toBe(400);
		expect(service.createRole).not.toHaveBeenCalled();
	});
});

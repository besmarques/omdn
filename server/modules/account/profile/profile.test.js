import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

import createAccountModule from '#server/modules/account/accountModule';

function createDatabaseMock() {
	const connection = {
		beginTransaction: vi.fn().mockResolvedValue(),
		commit: vi.fn().mockResolvedValue(),
		execute: vi.fn(),
		release: vi.fn(),
		rollback: vi.fn().mockResolvedValue(),
	};

	return {
		connection,
		db: {
			execute: vi.fn(),
			getConnection: vi
				.fn()
				.mockResolvedValue(connection),
		},
	};
}

function createTestApp(db) {
	const app = express();

	app.use(express.json());

	app.use((req, _res, next) => {
		req.auth = {
			backofficeLocale: 'en',
			permissions: [],
			roles: ['subscriber'],
			user: {
				display_name: 'Old name',
				email: 'test@example.com',
				id: 42,
			},
		};

		next();
	});

	app.use('/api/account', createAccountModule(db));

	return app;
}

describe('PUT /api/account/profile', () => {
	it('rejects invalid profile data', async () => {
		const { db } = createDatabaseMock();

		const response = await request(
			createTestApp(db),
		)
			.put('/api/account/profile')
			.send({
				backofficeLocale: 'invalid',
				displayName: '',
			});

		expect(response.status).toBe(400);
		expect(db.getConnection).not.toHaveBeenCalled();
	});

	it('updates the profile and returns the current account shape', async () => {
		const { connection, db } =
			createDatabaseMock();

		connection.execute
			.mockResolvedValueOnce([
				{ affectedRows: 1 },
			])
			.mockResolvedValueOnce([
				{ affectedRows: 1 },
			])
			.mockResolvedValueOnce([
				[
					{
						backoffice_locale: 'pt',
						display_name: 'Bruno',
						email: 'test@example.com',
						id: 42,
						status: 'active',
					},
				],
			]);

		const response = await request(
			createTestApp(db),
		)
			.put('/api/account/profile')
			.send({
				backofficeLocale: 'pt',
				displayName: 'Bruno',
			});

		expect(response.status).toBe(200);
		expect(response.body).toEqual({
			status: true,
			message: 'Profile updated',
			data: {
				backofficeLocale: 'pt',
				permissions: [],
				roles: ['subscriber'],
				user: {
					display_name: 'Bruno',
					email: 'test@example.com',
					id: 42,
					status: 'active',
				},
			},
		});

		expect(connection.commit).toHaveBeenCalledOnce();
		expect(connection.rollback).not.toHaveBeenCalled();
		expect(connection.release).toHaveBeenCalledOnce();
	});
});

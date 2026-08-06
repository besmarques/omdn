import { z } from 'zod';

const idSchema = z.coerce.number().int().positive();

const roleIdsSchema = z
	.array(z.number().int().positive())
	.min(1)
	.transform((values) => [...new Set(values)]);

const permissionIdsSchema = z
	.array(z.number().int().positive())
	.transform((values) => [...new Set(values)]);

const createUserSchema = z
	.object({
		displayName: z.string().trim().min(2).max(100),
		email: z.string().trim().toLowerCase().email().max(254),
		password: z.string().min(15).max(128),
		roleIds: roleIdsSchema,
		status: z.enum(['active', 'blocked']),
	})
	.strict();

const updateUserSchema = z
	.object({
		displayName: z.string().trim().min(2).max(100),
		roleIds: roleIdsSchema,
		status: z.enum(['pending', 'active', 'blocked']),
	})
	.strict();

const createRoleSchema = z
	.object({
		label: z.string().trim().min(2).max(100),
		permissionIds: permissionIdsSchema,
		slug: z
			.string()
			.trim()
			.toLowerCase()
			.regex(/^[a-z][a-z0-9-]{1,49}$/),
	})
	.strict();

const updateRoleSchema = z
	.object({
		label: z.string().trim().min(2).max(100),
		permissionIds: permissionIdsSchema,
	})
	.strict();

function invalidResponse(res, validation, message) {
	return res.status(400).json({
		errors: validation.error.flatten().fieldErrors,
		message,
		status: false,
	});
}

function knownErrorResponse(error, res) {
	const responses = {
		ADMINISTRATOR_PERMISSIONS_REQUIRED: [
			409,
			'Administrator must keep users, roles, and settings management permissions',
		],
		INVALID_PERMISSION_IDS: [
			400,
			'One or more selected permissions do not exist',
		],
		INVALID_ROLE_IDS: [
			400,
			'One or more selected roles do not exist',
		],
		ROLE_NOT_FOUND: [404, 'Role not found'],
		SELF_MANAGEMENT_FORBIDDEN: [
			400,
			'Use the Profile page to manage your own account',
		],
		USER_NOT_FOUND: [404, 'User not found'],
	};

	if (error.code === 'ER_DUP_ENTRY') {
		return res.status(409).json({
			message: 'A user or role with that unique value already exists',
			status: false,
		});
	}

	const response = responses[error.code];

	if (!response) {
		return null;
	}

	return res.status(response[0]).json({
		message: response[1],
		status: false,
	});
}

export default function createAdminAccessController(service) {
	return Object.freeze({
		async createRole(req, res, next) {
			const validation = createRoleSchema.safeParse(req.body);

			if (!validation.success) {
				return invalidResponse(
					res,
					validation,
					'Invalid role data',
				);
			}

			try {
				const data = await service.createRole(validation.data);
				return res.status(201).json({
					data,
					message: 'Role created',
					status: true,
				});
			} catch (error) {
				return knownErrorResponse(error, res) ?? next(error);
			}
		},

		async createUser(req, res, next) {
			const validation = createUserSchema.safeParse(req.body);

			if (!validation.success) {
				return invalidResponse(
					res,
					validation,
					'Invalid user data',
				);
			}

			try {
				const data = await service.createUser(
					validation.data,
					Number(req.auth.user.id),
				);

				return res.status(201).json({
					data,
					message: 'User created',
					status: true,
				});
			} catch (error) {
				return knownErrorResponse(error, res) ?? next(error);
			}
		},

		async listRoles(_req, res, next) {
			try {
				return res.json({
					data: await service.listRoles(),
					status: true,
				});
			} catch (error) {
				return next(error);
			}
		},

		async listUsers(_req, res, next) {
			try {
				return res.json({
					data: await service.listUsers(),
					status: true,
				});
			} catch (error) {
				return next(error);
			}
		},

		async updateRole(req, res, next) {
			const id = idSchema.safeParse(req.params.id);
			const validation = updateRoleSchema.safeParse(req.body);

			if (!id.success || !validation.success) {
				return res.status(400).json({
					message: 'Invalid role data',
					status: false,
				});
			}

			try {
				return res.json({
					data: await service.updateRole(
						id.data,
						validation.data,
					),
					message: 'Role updated',
					status: true,
				});
			} catch (error) {
				return knownErrorResponse(error, res) ?? next(error);
			}
		},

		async updateUser(req, res, next) {
			const id = idSchema.safeParse(req.params.id);
			const validation = updateUserSchema.safeParse(req.body);

			if (!id.success || !validation.success) {
				return res.status(400).json({
					message: 'Invalid user data',
					status: false,
				});
			}

			try {
				return res.json({
					data: await service.updateUser(
						id.data,
						validation.data,
						Number(req.auth.user.id),
					),
					message: 'User updated',
					status: true,
				});
			} catch (error) {
				return knownErrorResponse(error, res) ?? next(error);
			}
		},
	});
}

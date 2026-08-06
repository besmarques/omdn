function normalizeRole(row) {
	return {
		id: Number(row.id),
		label: row.label,
		slug: row.slug,
	};
}

function normalizePermission(row) {
	return {
		code: row.code,
		description: row.description,
		id: Number(row.id),
	};
}

function placeholders(values) {
	return values.map(() => '?').join(', ');
}

async function withTransaction(db, callback) {
	const connection = await db.getConnection();

	try {
		await connection.beginTransaction();
		const result = await callback(connection);
		await connection.commit();
		return result;
	} catch (error) {
		await connection.rollback();
		throw error;
	} finally {
		connection.release();
	}
}

export default function createAdminAccessRepository(db) {
	async function listUsers(executor = db) {
		const [users] = await executor.execute(
			`SELECT
				id,
				email,
				display_name,
				backoffice_locale,
				status,
				email_verified_at,
				last_login_at,
				created_at
			FROM users
			WHERE status <> 'deleted'
			ORDER BY display_name, email, id`,
		);

		const [assignments] = await executor.execute(
			`SELECT
				user_roles.user_id,
				roles.id,
				roles.slug,
				roles.label
			FROM user_roles
			INNER JOIN roles
				ON roles.id = user_roles.role_id
			INNER JOIN users
				ON users.id = user_roles.user_id
			WHERE users.status <> 'deleted'
			ORDER BY roles.label, roles.id`,
		);

		const [roles] = await executor.execute(
			`SELECT id, slug, label
			FROM roles
			ORDER BY label, id`,
		);

		const rolesByUser = new Map();

		for (const assignment of assignments) {
			const userId = Number(assignment.user_id);
			const userRoles = rolesByUser.get(userId) ?? [];
			userRoles.push(normalizeRole(assignment));
			rolesByUser.set(userId, userRoles);
		}

		return {
			roles: roles.map(normalizeRole),
			users: users.map((user) => ({
				backofficeLocale:
					user.backoffice_locale ?? 'en',
				createdAt: user.created_at,
				displayName: user.display_name,
				email: user.email,
				emailVerifiedAt:
					user.email_verified_at,
				id: Number(user.id),
				lastLoginAt: user.last_login_at,
				roles:
					rolesByUser.get(Number(user.id)) ?? [],
				status: user.status,
			})),
		};
	}

	async function listRoles(executor = db) {
		const [roles] = await executor.execute(
			`SELECT
				roles.id,
				roles.slug,
				roles.label,
				roles.created_at,
				roles.updated_at,
				COUNT(DISTINCT user_roles.user_id) AS user_count
			FROM roles
			LEFT JOIN user_roles
				ON user_roles.role_id = roles.id
			GROUP BY
				roles.id,
				roles.slug,
				roles.label,
				roles.created_at,
				roles.updated_at
			ORDER BY roles.label, roles.id`,
		);

		const [permissions] = await executor.execute(
			`SELECT id, code, description
			FROM permissions
			ORDER BY code, id`,
		);

		const [assignments] = await executor.execute(
			`SELECT
				role_permissions.role_id,
				permissions.id,
				permissions.code,
				permissions.description
			FROM role_permissions
			INNER JOIN permissions
				ON permissions.id =
					role_permissions.permission_id
			ORDER BY permissions.code, permissions.id`,
		);

		const permissionsByRole = new Map();

		for (const assignment of assignments) {
			const roleId = Number(assignment.role_id);
			const rolePermissions =
				permissionsByRole.get(roleId) ?? [];
			rolePermissions.push(
				normalizePermission(assignment),
			);
			permissionsByRole.set(roleId, rolePermissions);
		}

		return {
			permissions: permissions.map(normalizePermission),
			roles: roles.map((role) => ({
				createdAt: role.created_at,
				id: Number(role.id),
				label: role.label,
				permissions:
					permissionsByRole.get(Number(role.id)) ?? [],
				slug: role.slug,
				updatedAt: role.updated_at,
				userCount: Number(role.user_count),
			})),
		};
	}

	async function assertRoleIds(roleIds, executor) {
		const [roles] = await executor.execute(
			`SELECT id
			FROM roles
			WHERE id IN (${placeholders(roleIds)})`,
			roleIds,
		);

		if (roles.length !== roleIds.length) {
			const error = new Error('Invalid role selection');
			error.code = 'INVALID_ROLE_IDS';
			throw error;
		}
	}

	async function assertPermissionIds(
		permissionIds,
		executor,
	) {
		if (permissionIds.length === 0) {
			return [];
		}

		const [permissions] = await executor.execute(
			`SELECT id, code
			FROM permissions
			WHERE id IN (${placeholders(permissionIds)})`,
			permissionIds,
		);

		if (permissions.length !== permissionIds.length) {
			const error = new Error(
				'Invalid permission selection',
			);
			error.code = 'INVALID_PERMISSION_IDS';
			throw error;
		}

		return permissions;
	}

	async function replaceUserRoles(
		userId,
		roleIds,
		actorUserId,
		executor,
	) {
		await assertRoleIds(roleIds, executor);

		await executor.execute(
			`DELETE FROM user_roles WHERE user_id = ?`,
			[userId],
		);

		const values = roleIds.map(() => '(?, ?, ?)').join(', ');
		const parameters = roleIds.flatMap((roleId) => [
			userId,
			roleId,
			actorUserId,
		]);

		await executor.execute(
			`INSERT INTO user_roles (
				user_id,
				role_id,
				assigned_by
			) VALUES ${values}`,
			parameters,
		);
	}

	async function replaceRolePermissions(
		roleId,
		permissionIds,
		executor,
	) {
		const permissions = await assertPermissionIds(
			permissionIds,
			executor,
		);

		const [[role]] = await executor.execute(
			`SELECT slug FROM roles WHERE id = ? LIMIT 1`,
			[roleId],
		);

		if (!role) {
			const error = new Error('Role not found');
			error.code = 'ROLE_NOT_FOUND';
			throw error;
		}

		if (role.slug === 'administrator') {
			const selectedCodes = new Set(
				permissions.map(({ code }) => code),
			);

			const requiredCodes = [
				'roles.manage',
				'settings.manage',
				'users.manage',
			];

			if (
				requiredCodes.some(
					(code) => !selectedCodes.has(code),
				)
			) {
				const error = new Error(
					'Administrator permissions are required',
				);
				error.code =
					'ADMINISTRATOR_PERMISSIONS_REQUIRED';
				throw error;
			}
		}

		await executor.execute(
			`DELETE FROM role_permissions WHERE role_id = ?`,
			[roleId],
		);

		if (permissionIds.length === 0) {
			return;
		}

		const values = permissionIds
			.map(() => '(?, ?)')
			.join(', ');

		const parameters = permissionIds.flatMap(
			(permissionId) => [roleId, permissionId],
		);

		await executor.execute(
			`INSERT INTO role_permissions (
				role_id,
				permission_id
			) VALUES ${values}`,
			parameters,
		);
	}

	async function createUser(
		{
			displayName,
			email,
			passwordHash,
			roleIds,
			status,
		},
		actorUserId,
	) {
		await withTransaction(db, async (connection) => {
			const [result] = await connection.execute(
				`INSERT INTO users (
					email,
					display_name,
					password_hash,
					backoffice_locale,
					status,
					email_verified_at
				) VALUES (
					?,
					?,
					?,
					'en',
					?,
					CASE
						WHEN ? = 'active'
						THEN CURRENT_TIMESTAMP(3)
						ELSE NULL
					END
				)`,
				[
					email,
					displayName,
					passwordHash,
					status,
					status,
				],
			);

			await replaceUserRoles(
				Number(result.insertId),
				roleIds,
				actorUserId,
				connection,
			);
		});

		return listUsers();
	}

	async function updateUser(
		userId,
		{ displayName, roleIds, status },
		actorUserId,
	) {
		if (userId === actorUserId) {
			const error = new Error(
				'Use the profile page to manage your own account',
			);
			error.code = 'SELF_MANAGEMENT_FORBIDDEN';
			throw error;
		}

		await withTransaction(db, async (connection) => {
			const [[user]] = await connection.execute(
				`SELECT id
				FROM users
				WHERE id = ?
					AND status <> 'deleted'
				LIMIT 1
				FOR UPDATE`,
				[userId],
			);

			if (!user) {
				const error = new Error('User not found');
				error.code = 'USER_NOT_FOUND';
				throw error;
			}

			await connection.execute(
				`UPDATE users
				SET
					display_name = ?,
					status = ?,
					email_verified_at = CASE
						WHEN ? = 'active'
						THEN COALESCE(
							email_verified_at,
							CURRENT_TIMESTAMP(3)
						)
						ELSE email_verified_at
					END
				WHERE id = ?`,
				[displayName, status, status, userId],
			);

			await connection.execute(
				`UPDATE authors
				SET display_name = ?
				WHERE user_id = ?`,
				[displayName, userId],
			);

			await replaceUserRoles(
				userId,
				roleIds,
				actorUserId,
				connection,
			);
		});

		return listUsers();
	}

	async function createRole(
		{ label, permissionIds, slug },
	) {
		await withTransaction(db, async (connection) => {
			const [result] = await connection.execute(
				`INSERT INTO roles (slug, label)
				VALUES (?, ?)`,
				[slug, label],
			);

			await replaceRolePermissions(
				Number(result.insertId),
				permissionIds,
				connection,
			);
		});

		return listRoles();
	}

	async function updateRole(
		roleId,
		{ label, permissionIds },
	) {
		await withTransaction(db, async (connection) => {
			const [[role]] = await connection.execute(
				`SELECT id
				FROM roles
				WHERE id = ?
				LIMIT 1
				FOR UPDATE`,
				[roleId],
			);

			if (!role) {
				const error = new Error('Role not found');
				error.code = 'ROLE_NOT_FOUND';
				throw error;
			}

			await connection.execute(
				`UPDATE roles
				SET label = ?
				WHERE id = ?`,
				[label, roleId],
			);

			await replaceRolePermissions(
				roleId,
				permissionIds,
				connection,
			);
		});

		return listRoles();
	}

	return Object.freeze({
		createRole,
		createUser,
		listRoles,
		listUsers,
		updateRole,
		updateUser,
	});
}

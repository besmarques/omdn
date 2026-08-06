export default function resolvePrincipal(db) {
	return async function resolvePrincipalMiddleware(
		req,
		_res,
		next,
	) {
		const userId = req.session?.userId;

		if (!userId) {
			return next();
		}

		try {
			const [users] = await db.execute(
				`
					SELECT
						users.id,
						users.email,
						users.display_name,
						users.status,
						users.email_verified_at,
						users.last_login_at,
						users.created_at,
						(
							SELECT backoffice_locale
							FROM platform_settings
							WHERE id = 1
						) AS backoffice_locale
					FROM users
					WHERE users.id = ?
						AND users.status = 'active'
					LIMIT 1
				`,
				[userId],
			);

			const record = users[0];

			if (!record) {
				return req.session.destroy(next);
			}

			const {
				backoffice_locale: backofficeLocale,
				...user
			} = record;

			const [roles] = await db.execute(
				`
					SELECT roles.slug
					FROM user_roles
					INNER JOIN roles
						ON roles.id = user_roles.role_id
					WHERE user_roles.user_id = ?
				`,
				[userId],
			);

			const [permissions] = await db.execute(
				`
					SELECT DISTINCT permissions.code
					FROM user_roles
					INNER JOIN role_permissions
						ON role_permissions.role_id =
							user_roles.role_id
					INNER JOIN permissions
						ON permissions.id =
							role_permissions.permission_id
					WHERE user_roles.user_id = ?
				`,
				[userId],
			);

			req.auth = {
				backofficeLocale:
					backofficeLocale ?? 'en',
				permissions: permissions.map(
					(permission) => permission.code,
				),
				roles: roles.map((role) => role.slug),
				user,
			};

			return next();
		} catch (error) {
			return next(error);
		}
	};
}

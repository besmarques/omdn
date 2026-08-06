export default function createProfileRepository(db) {
	async function updateProfile(
		userId,
		{ backofficeLocale, displayName },
	) {
		const connection = await db.getConnection();

		try {
			await connection.beginTransaction();

			await connection.execute(
				`UPDATE users
				SET
					display_name = ?,
					backoffice_locale = ?
				WHERE id = ?
					AND status = 'active'`,
				[
					displayName,
					backofficeLocale,
					userId,
				],
			);

			await connection.execute(
				`UPDATE authors
				SET display_name = ?
				WHERE user_id = ?`,
				[displayName, userId],
			);

			const [users] = await connection.execute(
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
				WHERE id = ?
					AND status = 'active'
				LIMIT 1`,
				[userId],
			);

			await connection.commit();

			return users[0] ?? null;
		} catch (error) {
			await connection.rollback();
			throw error;
		} finally {
			connection.release();
		}
	}

	return Object.freeze({
		updateProfile,
	});
}

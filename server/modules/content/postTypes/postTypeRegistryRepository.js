export default function createPostTypeRegistryRepository(db) {
	async function sync(manifests) {
		const connection = await db.getConnection();
		try {
			await connection.beginTransaction();
			const enabledIds = manifests.map(({ id }) => id);

			if (enabledIds.length === 0) {
				await connection.execute(`UPDATE content_types SET is_enabled = 0`);
			} else {
				const placeholders = enabledIds.map(() => '?').join(', ');
				await connection.execute(`UPDATE content_types SET is_enabled = 0 WHERE slug NOT IN (${placeholders})`, enabledIds);
			}

			for (const manifest of manifests) {
				const label = manifest.labels?.en?.singular ?? manifest.id;
				await connection.execute(
					`INSERT INTO content_types (slug, label, is_enabled)
					 VALUES (?, ?, 1)
					 ON DUPLICATE KEY UPDATE label = VALUES(label), is_enabled = 1`,
					[manifest.id, label],
				);
			}

			const [languages] = await connection.execute(`SELECT locale FROM content_languages ORDER BY sort_order, locale`);
			for (const language of languages) {
				for (const manifest of manifests) {
					const pathSegment = manifest.routeSegments?.[language.locale] ?? manifest.defaultRouteSegment ?? manifest.id;
					await connection.execute(
						`INSERT INTO content_language_routes (locale, content_type, path_segment)
						 SELECT ?, ?, ?
						 WHERE NOT EXISTS (
							SELECT 1
							FROM content_language_routes
							WHERE locale = ? AND content_type = ?
						 )`,
						[language.locale, manifest.id, pathSegment, language.locale, manifest.id],
					);
				}
			}

			await connection.commit();
		} catch (error) {
			await connection.rollback();
			throw error;
		} finally {
			connection.release();
		}
	}

	return Object.freeze({ sync });
}

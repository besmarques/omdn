export default function createContentLanguageRepository(db) {
	async function list() {
		const [languageRows, routeRows] = await Promise.all([
			db.execute(
				`SELECT locale, label, native_name, is_active, is_default, sort_order
				 FROM content_languages
				 ORDER BY sort_order, locale`,
			),
			db.execute(
				`SELECT locale, content_type, path_segment
				 FROM content_language_routes
				 ORDER BY locale, content_type`,
			),
		]);

		const routesByLocale = new Map();
		for (const row of routeRows[0]) {
			const routes = routesByLocale.get(row.locale) ?? {};
			routes[row.content_type] = row.path_segment;
			routesByLocale.set(row.locale, routes);
		}

		return languageRows[0].map((row) => ({
			active: Boolean(row.is_active),
			default: Boolean(row.is_default),
			label: row.label,
			locale: row.locale,
			nativeName: row.native_name,
			routes: routesByLocale.get(row.locale) ?? {},
			sortOrder: Number(row.sort_order),
		}));
	}

	async function update(settings, actorId) {
		const connection = await db.getConnection();
		try {
			await connection.beginTransaction();
			await connection.execute(`UPDATE content_languages SET is_default = 0, updated_by_user_id = ?`, [actorId]);

			for (const [index, language] of settings.languages.entries()) {
				await connection.execute(
					`INSERT INTO content_languages (
						locale, label, native_name, is_active, is_default, sort_order, updated_by_user_id
					 ) VALUES (?, ?, ?, ?, ?, ?, ?)
					 ON DUPLICATE KEY UPDATE
						label = VALUES(label),
						native_name = VALUES(native_name),
						is_active = VALUES(is_active),
						is_default = VALUES(is_default),
						sort_order = VALUES(sort_order),
						updated_by_user_id = VALUES(updated_by_user_id)`,
					[
						language.locale,
						language.label,
						language.nativeName,
						language.active ? 1 : 0,
						language.locale === settings.defaultLocale ? 1 : 0,
						index,
						actorId,
					],
				);

				for (const [contentType, pathSegment] of Object.entries(language.routes)) {
					await connection.execute(
						`INSERT INTO content_language_routes (locale, content_type, path_segment)
						 VALUES (?, ?, ?)
						 ON DUPLICATE KEY UPDATE path_segment = VALUES(path_segment)`,
						[language.locale, contentType, pathSegment],
					);
				}
			}

			await connection.commit();
			return list();
		} catch (error) {
			await connection.rollback();
			throw error;
		} finally {
			connection.release();
		}
	}

	return { list, update };
}

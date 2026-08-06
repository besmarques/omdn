export default function createPlatformSettingsRepository(db) {
	async function getSettings() {
		const [[row]] = await db.execute(
			`SELECT
				backoffice_locale,
				updated_by_user_id,
				updated_at
			FROM platform_settings
			WHERE id = 1`,
		);

		if (!row) {
			throw new Error(
				'Platform settings have not been initialized',
			);
		}

		return normalizeSettings(row);
	}

	async function updateSettings(settings, actorId) {
		await db.execute(
			`UPDATE platform_settings
			SET
				backoffice_locale = ?,
				updated_by_user_id = ?
			WHERE id = 1`,
			[settings.backofficeLocale, actorId],
		);

		return getSettings();
	}

	return Object.freeze({
		getSettings,
		updateSettings,
	});
}

function normalizeSettings(row) {
	return Object.freeze({
		backofficeLocale: row.backoffice_locale,
		updatedAt: row.updated_at,
		updatedByUserId:
			row.updated_by_user_id === null
				? null
				: Number(row.updated_by_user_id),
	});
}

function parseJson(value, fallback = {}) {
	if (value === null || value === undefined) return fallback;
	return typeof value === 'string' ? JSON.parse(value) : value;
}

function normalizeNotification(row) {
	return {
		actionUrl: row.action_url ?? null,
		audience: row.audience,
		createdAt: row.created_at,
		dismissible: Boolean(row.dismissible),
		expiresAt: row.expires_at ?? null,
		id: Number(row.id),
		message: row.message,
		metadata: parseJson(row.metadata),
		readAt: row.read_at ?? null,
		severity: row.severity,
		title: row.title,
		updatedAt: row.updated_at,
		userId: row.user_id === null ? null : Number(row.user_id),
	};
}

export default function createNotificationRepository(db) {
	async function create(notification, executor = db) {
		const [result] = await executor.execute(
			`INSERT INTO notifications (
				audience,
				user_id,
				severity,
				title,
				message,
				action_url,
				metadata,
				dismissible,
				expires_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			[
				notification.audience,
				notification.userId ?? null,
				notification.severity ?? 'info',
				notification.title,
				notification.message,
				notification.actionUrl ?? null,
				notification.metadata ? JSON.stringify(notification.metadata) : null,
				notification.dismissible === false ? 0 : 1,
				notification.expiresAt ?? null,
			],
		);

		return {
			id: Number(result.insertId),
			...notification,
		};
	}

	async function update(id, changes) {
		const fields = [];
		const values = [];

		for (const [key, column] of [
			['severity', 'severity'],
			['title', 'title'],
			['message', 'message'],
			['actionUrl', 'action_url'],
			['expiresAt', 'expires_at'],
		]) {
			if (Object.hasOwn(changes, key)) {
				fields.push(`${column} = ?`);
				values.push(changes[key]);
			}
		}

		if (Object.hasOwn(changes, 'metadata')) {
			fields.push('metadata = ?');
			values.push(changes.metadata ? JSON.stringify(changes.metadata) : null);
		}

		if (fields.length === 0) return 0;

		values.push(id);
		const [result] = await db.execute(
			`UPDATE notifications SET ${fields.join(', ')} WHERE id = ?`,
			values,
		);
		return result.affectedRows;
	}

	async function listVisible(userId = null) {
		if (!userId) {
			const [rows] = await db.execute(
				`SELECT
					id, audience, user_id, severity, title, message, action_url,
					metadata, dismissible, expires_at, created_at, updated_at,
					NULL AS read_at
				 FROM notifications
				 WHERE audience = 'public'
					AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP(3))
				 ORDER BY updated_at DESC, id DESC
				 LIMIT 50`,
			);
			return rows.map(normalizeNotification);
		}

		const [rows] = await db.execute(
			`SELECT
				n.id, n.audience, n.user_id, n.severity, n.title, n.message,
				n.action_url, n.metadata, n.dismissible, n.expires_at,
				n.created_at, n.updated_at, s.read_at
			 FROM notifications n
			 LEFT JOIN notification_user_state s
				ON s.notification_id = n.id AND s.user_id = ?
			 WHERE (n.expires_at IS NULL OR n.expires_at > CURRENT_TIMESTAMP(3))
				AND s.dismissed_at IS NULL
				AND (
					n.audience = 'public'
					OR n.audience = 'authenticated'
					OR (n.audience = 'user' AND n.user_id = ?)
					OR (
						n.audience = 'admin'
						AND EXISTS (
							SELECT 1 FROM user_roles WHERE user_roles.user_id = ?
						)
					)
				)
			 ORDER BY n.updated_at DESC, n.id DESC
			 LIMIT 50`,
			[userId, userId, userId],
		);

		return rows.map(normalizeNotification);
	}

	async function canUserAccess(notificationId, userId) {
		const [[row]] = await db.execute(
			`SELECT n.id
			 FROM notifications n
			 WHERE n.id = ?
				AND (
					n.audience = 'public'
					OR n.audience = 'authenticated'
					OR (n.audience = 'user' AND n.user_id = ?)
					OR (
						n.audience = 'admin'
						AND EXISTS (
							SELECT 1 FROM user_roles WHERE user_roles.user_id = ?
						)
					)
				)
			 LIMIT 1`,
			[notificationId, userId, userId],
		);
		return Boolean(row);
	}

	async function mark(notificationId, userId, { dismissed = false, read = false }) {
		if (!(await canUserAccess(notificationId, userId))) return 0;

		await db.execute(
			`INSERT INTO notification_user_state (
				notification_id,
				user_id,
				read_at,
				dismissed_at
			) VALUES (?, ?, ?, ?)
			ON DUPLICATE KEY UPDATE
				read_at = CASE WHEN VALUES(read_at) IS NULL THEN read_at ELSE VALUES(read_at) END,
				dismissed_at = CASE WHEN VALUES(dismissed_at) IS NULL THEN dismissed_at ELSE VALUES(dismissed_at) END`,
			[
				notificationId,
				userId,
				read || dismissed ? new Date() : null,
				dismissed ? new Date() : null,
			],
		);
		return 1;
	}

	async function resetState(notificationId) {
		const [result] = await db.execute(
			`DELETE FROM notification_user_state WHERE notification_id = ?`,
			[notificationId],
		);
		return result.affectedRows;
	}

	async function markAllRead(userId) {
		const [result] = await db.execute(
			`INSERT INTO notification_user_state (notification_id, user_id, read_at)
			 SELECT n.id, ?, CURRENT_TIMESTAMP(3)
			 FROM notifications n
			 WHERE (n.expires_at IS NULL OR n.expires_at > CURRENT_TIMESTAMP(3))
				AND (
					n.audience = 'public'
					OR n.audience = 'authenticated'
					OR (n.audience = 'user' AND n.user_id = ?)
					OR (
						n.audience = 'admin'
						AND EXISTS (
							SELECT 1 FROM user_roles WHERE user_roles.user_id = ?
						)
					)
				)
			 ON DUPLICATE KEY UPDATE read_at = VALUES(read_at)`,
			[userId, userId, userId],
		);
		return result.affectedRows;
	}

	return {
		create,
		listVisible,
		mark,
		markAllRead,
		resetState,
		update,
	};
}

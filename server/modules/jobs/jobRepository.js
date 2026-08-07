function parseJson(value, fallback = {}) {
	if (value === null || value === undefined) return fallback;
	return typeof value === 'string' ? JSON.parse(value) : value;
}

function normalizeJob(row) {
	return {
		attempts: Number(row.attempts),
		createdByUserId: row.created_by_user_id === null ? null : Number(row.created_by_user_id),
		groupKey: row.group_key ?? null,
		id: Number(row.id),
		maxAttempts: Number(row.max_attempts),
		notificationId: row.notification_id === null ? null : Number(row.notification_id),
		payload: parseJson(row.payload),
		progressCurrent: Number(row.progress_current),
		progressTotal: row.progress_total === null ? null : Number(row.progress_total),
		state: parseJson(row.state),
		status: row.status,
		type: row.type,
	};
}

export default function createJobRepository(db) {
	async function create(job) {
		const [result] = await db.execute(
			`INSERT INTO background_jobs (
				type,
				group_key,
				payload,
				state,
				progress_total,
				max_attempts,
				created_by_user_id
			) VALUES (?, ?, ?, ?, ?, ?, ?)`,
			[
				job.type,
				job.groupKey ?? null,
				JSON.stringify(job.payload ?? {}),
				JSON.stringify(job.state ?? {}),
				job.progressTotal ?? null,
				job.maxAttempts ?? 5,
				job.createdByUserId ?? null,
			],
		);

		return {
			attempts: 0,
			createdByUserId: job.createdByUserId ?? null,
			groupKey: job.groupKey ?? null,
			id: Number(result.insertId),
			maxAttempts: job.maxAttempts ?? 5,
			notificationId: null,
			payload: job.payload ?? {},
			progressCurrent: 0,
			progressTotal: job.progressTotal ?? null,
			state: job.state ?? {},
			status: 'pending',
			type: job.type,
		};
	}

	async function attachNotification(jobId, notificationId) {
		await db.execute(
			`UPDATE background_jobs SET notification_id = ? WHERE id = ?`,
			[notificationId, jobId],
		);
	}

	async function claimNext(workerId, staleLockMs) {
		const connection = await db.getConnection();
		try {
			await connection.beginTransaction();
			const [[row]] = await connection.execute(
				`SELECT
					id, type, group_key, status, payload, state,
					progress_current, progress_total, attempts, max_attempts,
					created_by_user_id, notification_id
				 FROM background_jobs
				 WHERE (
					(status = 'pending' AND available_at <= CURRENT_TIMESTAMP(3))
					OR (
						status = 'processing'
						AND (
							locked_at IS NULL
							OR locked_at <= DATE_SUB(CURRENT_TIMESTAMP(3), INTERVAL ? MICROSECOND)
						)
					)
				 )
				 ORDER BY id
				 LIMIT 1
				 FOR UPDATE SKIP LOCKED`,
				[staleLockMs * 1000],
			);

			if (!row) {
				await connection.commit();
				return null;
			}

			await connection.execute(
				`UPDATE background_jobs
				 SET status = 'processing',
					locked_at = CURRENT_TIMESTAMP(3),
					locked_by = ?,
					started_at = COALESCE(started_at, CURRENT_TIMESTAMP(3))
				 WHERE id = ?`,
				[workerId, row.id],
			);
			await connection.commit();
			return normalizeJob(row);
		} catch (error) {
			await connection.rollback();
			throw error;
		} finally {
			connection.release();
		}
	}

	async function checkpoint(job, workerId, result) {
		const [update] = await db.execute(
			`UPDATE background_jobs
			 SET status = 'pending',
				state = ?,
				progress_current = ?,
				progress_total = ?,
				available_at = CURRENT_TIMESTAMP(3),
				locked_at = NULL,
				locked_by = NULL,
				attempts = 0,
				last_error = NULL
			 WHERE id = ? AND locked_by = ? AND status = 'processing'`,
			[
				JSON.stringify(result.state ?? {}),
				result.progressCurrent ?? job.progressCurrent,
				result.progressTotal ?? job.progressTotal,
				job.id,
				workerId,
			],
		);
		if (update.affectedRows !== 1) throw new Error('Background job claim was lost');
	}

	async function complete(job, workerId, result) {
		const status = result.status === 'completed_with_errors' ? 'completed_with_errors' : 'completed';
		const [update] = await db.execute(
			`UPDATE background_jobs
			 SET status = ?,
				state = ?,
				progress_current = ?,
				progress_total = ?,
				completed_at = CURRENT_TIMESTAMP(3),
				locked_at = NULL,
				locked_by = NULL,
				last_error = NULL
			 WHERE id = ? AND locked_by = ? AND status = 'processing'`,
			[
				status,
				JSON.stringify(result.state ?? {}),
				result.progressCurrent ?? job.progressCurrent,
				result.progressTotal ?? job.progressTotal,
				job.id,
				workerId,
			],
		);
		if (update.affectedRows !== 1) throw new Error('Background job claim was lost');
	}

	async function fail(job, workerId, error, retryDelayMs) {
		const attempts = job.attempts + 1;
		const permanent = attempts >= job.maxAttempts;
		const [update] = await db.execute(
			permanent
				? `UPDATE background_jobs
				   SET status = 'failed', attempts = ?, completed_at = CURRENT_TIMESTAMP(3),
					   locked_at = NULL, locked_by = NULL, last_error = ?
				   WHERE id = ? AND locked_by = ? AND status = 'processing'`
				: `UPDATE background_jobs
				   SET status = 'pending', attempts = ?,
					   available_at = DATE_ADD(CURRENT_TIMESTAMP(3), INTERVAL ? MICROSECOND),
					   locked_at = NULL, locked_by = NULL, last_error = ?
				   WHERE id = ? AND locked_by = ? AND status = 'processing'`,
			permanent
				? [attempts, String(error?.message ?? error).slice(0, 2000), job.id, workerId]
				: [attempts, retryDelayMs * 1000, String(error?.message ?? error).slice(0, 2000), job.id, workerId],
		);
		if (update.affectedRows !== 1) throw new Error('Background job claim was lost');
		return { attempts, permanent };
	}

	return {
		attachNotification,
		checkpoint,
		claimNext,
		complete,
		create,
		fail,
	};
}

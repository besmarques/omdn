#!/usr/bin/env bash
set -euo pipefail

if [ ! -f package.json ] || [ ! -d server ] || [ ! -d src ]; then
  echo "Run this script from the OMDN repository root." >&2
  exit 1
fi

mkdir -p server/modules/jobs/handlers server/modules/notifications src/notifications

cat > server/database/migrations/016_create_background_jobs_and_notifications.sql <<'__OMDN_PLATFORM_FILE__'
-- migrate:up
CREATE TABLE notifications (
	id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
	audience VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	user_id BIGINT UNSIGNED NULL,
	severity VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'info',
	title VARCHAR(255) NOT NULL,
	message TEXT NOT NULL,
	action_url VARCHAR(2048) NULL,
	metadata JSON NULL,
	dismissible TINYINT(1) NOT NULL DEFAULT 1,
	expires_at DATETIME(3) NULL,
	created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
	PRIMARY KEY (id),
	KEY idx_notifications_delivery (audience, user_id, expires_at, updated_at),
	CONSTRAINT chk_notifications_audience CHECK (audience IN ('public', 'authenticated', 'admin', 'user')),
	CONSTRAINT chk_notifications_severity CHECK (severity IN ('info', 'success', 'warning', 'error')),
	CONSTRAINT chk_notifications_user_audience CHECK (audience <> 'user' OR user_id IS NOT NULL),
	CONSTRAINT fk_notifications_user
		FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE notification_user_state (
	notification_id BIGINT UNSIGNED NOT NULL,
	user_id BIGINT UNSIGNED NOT NULL,
	read_at DATETIME(3) NULL,
	dismissed_at DATETIME(3) NULL,
	created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
	PRIMARY KEY (notification_id, user_id),
	KEY idx_notification_user_state_user (user_id, dismissed_at, read_at),
	CONSTRAINT fk_notification_user_state_notification
		FOREIGN KEY (notification_id) REFERENCES notifications (id) ON DELETE CASCADE,
	CONSTRAINT fk_notification_user_state_user
		FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE background_jobs (
	id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
	type VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	group_key VARCHAR(191) CHARACTER SET ascii COLLATE ascii_bin NULL,
	status VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'pending',
	payload JSON NOT NULL,
	state JSON NULL,
	progress_current BIGINT UNSIGNED NOT NULL DEFAULT 0,
	progress_total BIGINT UNSIGNED NULL,
	attempts INT UNSIGNED NOT NULL DEFAULT 0,
	max_attempts INT UNSIGNED NOT NULL DEFAULT 5,
	available_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	locked_at DATETIME(3) NULL,
	locked_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
	created_by_user_id BIGINT UNSIGNED NULL,
	notification_id BIGINT UNSIGNED NULL,
	started_at DATETIME(3) NULL,
	completed_at DATETIME(3) NULL,
	last_error VARCHAR(2000) NULL,
	created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
	PRIMARY KEY (id),
	KEY idx_background_jobs_pending (status, available_at, locked_at, id),
	KEY idx_background_jobs_group (group_key, status, id),
	KEY idx_background_jobs_creator (created_by_user_id, created_at),
	CONSTRAINT chk_background_jobs_status CHECK (
		status IN ('pending', 'processing', 'completed', 'completed_with_errors', 'failed', 'cancelled', 'superseded')
	),
	CONSTRAINT fk_background_jobs_creator
		FOREIGN KEY (created_by_user_id) REFERENCES users (id) ON DELETE SET NULL,
	CONSTRAINT fk_background_jobs_notification
		FOREIGN KEY (notification_id) REFERENCES notifications (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- migrate:down
DROP TABLE background_jobs;
DROP TABLE notification_user_state;
DROP TABLE notifications;
__OMDN_PLATFORM_FILE__

cat > server/modules/notifications/notificationRepository.js <<'__OMDN_PLATFORM_FILE__'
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
__OMDN_PLATFORM_FILE__

cat > server/modules/notifications/notificationService.js <<'__OMDN_PLATFORM_FILE__'
const audiences = new Set(['public', 'authenticated', 'admin', 'user']);
const severities = new Set(['info', 'success', 'warning', 'error']);

function cleanText(value, maximum, field) {
	const text = String(value ?? '').trim();
	if (!text || text.length > maximum) {
		throw new RangeError(`Invalid notification ${field}`);
	}
	return text;
}

export default function createNotificationService(repository) {
	async function create(input) {
		if (!audiences.has(input.audience)) throw new RangeError('Invalid notification audience');
		if (!severities.has(input.severity ?? 'info')) throw new RangeError('Invalid notification severity');
		if (input.audience === 'user' && !input.userId) throw new RangeError('User notifications require a user');

		return repository.create({
			actionUrl: input.actionUrl ?? null,
			audience: input.audience,
			dismissible: input.dismissible !== false,
			expiresAt: input.expiresAt ?? null,
			message: cleanText(input.message, 10_000, 'message'),
			metadata: input.metadata ?? null,
			severity: input.severity ?? 'info',
			title: cleanText(input.title, 255, 'title'),
			userId: input.userId ?? null,
		});
	}

	async function update(id, changes) {
		const { reopen = false, ...storedChanges } = changes;
		const updated = await repository.update(id, storedChanges);
		if (updated && reopen) await repository.resetState(id);
		return updated;
	}

	return {
		create,
		list: (userId = null) => repository.listVisible(userId),
		mark: (notificationId, userId, state) => repository.mark(notificationId, userId, state),
		markAllRead: (userId) => repository.markAllRead(userId),
		update,
	};
}
__OMDN_PLATFORM_FILE__

cat > server/modules/notifications/notificationController.js <<'__OMDN_PLATFORM_FILE__'
import { z } from 'zod';

const stateSchema = z
	.object({
		dismissed: z.boolean().optional(),
		read: z.boolean().optional(),
	})
	.strict()
	.refine((value) => value.dismissed === true || value.read === true, {
		message: 'Choose a notification state change',
	});

function parseId(value) {
	const id = Number(value);
	return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export default function createNotificationController(service) {
	return {
		async list(req, res, next) {
			try {
				const userId = Number(req.session?.userId) || null;
				return res.json({
					status: true,
					data: {
						authenticated: Boolean(userId),
						items: await service.list(userId),
					},
				});
			} catch (error) {
				return next(error);
			}
		},

		async mark(req, res, next) {
			const userId = Number(req.session?.userId) || null;
			if (!userId) return res.status(401).json({ status: false, message: 'Authentication required' });
			const notificationId = parseId(req.params.id);
			if (!notificationId) return res.status(400).json({ status: false, message: 'Invalid notification id' });
			const input = stateSchema.safeParse(req.body);
			if (!input.success) return res.status(400).json({ status: false, message: 'Invalid notification state' });

			try {
				const updated = await service.mark(notificationId, userId, input.data);
				if (!updated) return res.status(404).json({ status: false, message: 'Notification not found' });
				return res.json({ status: true, message: 'Notification updated' });
			} catch (error) {
				return next(error);
			}
		},

		async markAllRead(req, res, next) {
			const userId = Number(req.session?.userId) || null;
			if (!userId) return res.status(401).json({ status: false, message: 'Authentication required' });
			try {
				await service.markAllRead(userId);
				return res.json({ status: true, message: 'Notifications marked as read' });
			} catch (error) {
				return next(error);
			}
		},
	};
}
__OMDN_PLATFORM_FILE__

cat > server/modules/notifications/notificationRoutes.js <<'__OMDN_PLATFORM_FILE__'
import express from 'express';

export default function createNotificationRoutes(controller) {
	const router = express.Router();

	router.get('/', controller.list);
	router.post('/read-all', controller.markAllRead);
	router.patch('/:id', controller.mark);

	return router;
}
__OMDN_PLATFORM_FILE__

cat > server/modules/notifications/notificationModule.js <<'__OMDN_PLATFORM_FILE__'
import createNotificationController from './notificationController';
import createNotificationRoutes from './notificationRoutes';

export default function createNotificationModule(service) {
	return createNotificationRoutes(createNotificationController(service));
}
__OMDN_PLATFORM_FILE__

cat > server/modules/jobs/jobRepository.js <<'__OMDN_PLATFORM_FILE__'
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
__OMDN_PLATFORM_FILE__

cat > server/modules/jobs/jobService.js <<'__OMDN_PLATFORM_FILE__'
export default function createJobService(repository, notifications) {
	async function enqueue(input) {
		const job = await repository.create({
			createdByUserId: input.createdByUserId ?? null,
			groupKey: input.groupKey ?? null,
			maxAttempts: input.maxAttempts ?? 5,
			payload: input.payload ?? {},
			progressTotal: input.progressTotal ?? null,
			state: input.state ?? {},
			type: input.type,
		});

		if (input.notification) {
			const notification = await notifications.create({
				...input.notification,
				metadata: { ...(input.notification.metadata ?? {}), jobId: job.id },
				userId: input.notification.userId ?? input.createdByUserId ?? null,
			});
			await repository.attachNotification(job.id, notification.id);
			job.notificationId = notification.id;
		}

		return job;
	}

	return { enqueue };
}
__OMDN_PLATFORM_FILE__

cat > server/modules/jobs/jobRegistry.js <<'__OMDN_PLATFORM_FILE__'
export default function createJobRegistry(handlers = {}) {
	const registered = new Map(Object.entries(handlers));

	return Object.freeze({
		get(type) {
			return registered.get(type) ?? null;
		},
	});
}
__OMDN_PLATFORM_FILE__

cat > server/modules/jobs/jobWorker.js <<'__OMDN_PLATFORM_FILE__'
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

function retryDelayMs(attempts) {
	return Math.min(5 * 60 * 1000, 1000 * 2 ** Math.min(attempts, 8));
}

export default function createJobWorker({
	notifications,
	pollIntervalMs = 1000,
	registry,
	repository,
	staleLockMs = 60 * 1000,
	workerId = randomUUID(),
}) {
	let abortController;
	let loopPromise;
	let running = false;

	async function updateNotification(job, changes) {
		if (!job.notificationId || !changes) return;
		try {
			await notifications.update(job.notificationId, changes);
		} catch (error) {
			console.error('Unable to update background job notification', {
				error: error.message,
				jobId: job.id,
			});
		}
	}

	async function processNext() {
		const job = await repository.claimNext(workerId, staleLockMs);
		if (!job) return false;

		const handler = registry.get(job.type);
		if (!handler) {
			const error = new Error(`No handler is registered for background job type ${job.type}`);
			const failure = await repository.fail(job, workerId, error, 0);
			await updateNotification(job, {
				message: error.message,
				metadata: {
					jobId: job.id,
					status: failure.permanent ? 'failed' : 'retrying',
				},
				reopen: true,
				severity: failure.permanent ? 'error' : 'warning',
				title: failure.permanent ? 'Background job failed' : 'Background job retrying',
			});
			return true;
		}

		try {
			const result = await handler.process(job);
			if (result.done) {
				await repository.complete(job, workerId, result);
			} else {
				await repository.checkpoint(job, workerId, result);
			}
			await updateNotification(job, result.notification);
		} catch (error) {
			const delayMs = retryDelayMs(job.attempts);
			const failure = await repository.fail(job, workerId, error, delayMs);
			await updateNotification(job, {
				message: failure.permanent
					? String(error?.message ?? error)
					: `The job will retry automatically. ${String(error?.message ?? error)}`,
				metadata: {
					attempts: failure.attempts,
					jobId: job.id,
					status: failure.permanent ? 'failed' : 'retrying',
				},
				reopen: true,
				severity: failure.permanent ? 'error' : 'warning',
				title: failure.permanent ? 'Background job failed' : 'Background job retrying',
			});
			console.error('Background job processing failed', {
				attempts: failure.attempts,
				error: error.message,
				jobId: job.id,
				type: job.type,
			});
		}

		return true;
	}

	async function run() {
		while (running) {
			try {
				const processed = await processNext();
				if (!processed && running) {
					await delay(pollIntervalMs, undefined, {
						signal: abortController.signal,
					});
				}
			} catch (error) {
				if (error.name !== 'AbortError') {
					console.error('Background job worker failed', {
						error: error.message,
					});
				}
				if (running) {
					await delay(pollIntervalMs, undefined, {
						signal: abortController.signal,
					}).catch(() => {});
				}
			}
		}
	}

	function start() {
		if (running) return;
		running = true;
		abortController = new AbortController();
		loopPromise = run();
	}

	async function stop() {
		if (!running) return;
		running = false;
		abortController.abort();
		await loopPromise;
	}

	return {
		processNext,
		start,
		stop,
	};
}
__OMDN_PLATFORM_FILE__

cat > server/modules/jobs/handlers/mediaVariantSyncJob.js <<'__OMDN_PLATFORM_FILE__'
const batchSize = 20;

export default function createMediaVariantSyncJob(mediaService) {
	return {
		async process(job) {
			const state = {
				failedAssetIds: Array.isArray(job.state.failedAssetIds)
					? job.state.failedAssetIds
					: [],
				failedCount: Number(job.state.failedCount ?? 0),
				generatedVariants: Number(job.state.generatedVariants ?? 0),
				lastAssetId: Number(job.state.lastAssetId ?? 0),
				processed: Number(job.state.processed ?? 0),
				removedVariants: Number(job.state.removedVariants ?? 0),
			};

			const batch = await mediaService.syncVariantBatch({
				batchSize,
				generate: job.payload.generate ?? [],
				lastAssetId: state.lastAssetId,
				maxAssetId: Number(job.payload.maxAssetId ?? 0),
				remove: job.payload.remove ?? [],
			});

			const nextState = {
				failedAssetIds: [
					...state.failedAssetIds,
					...batch.failedAssetIds,
				].slice(-100),
				failedCount: state.failedCount + batch.failedCount,
				generatedVariants:
					state.generatedVariants + batch.generatedVariants,
				lastAssetId: batch.lastAssetId,
				processed: state.processed + batch.assetsProcessed,
				removedVariants:
					state.removedVariants + batch.removedVariants,
			};

			const total = Number(
				job.progressTotal ?? job.payload.totalAssets ?? 0,
			);
			const done = batch.done;
			const status =
				done && nextState.failedCount > 0
					? 'completed_with_errors'
					: 'completed';

			return {
				done,
				notification: done
					? {
							message:
								nextState.failedCount > 0
									? `${nextState.processed} image(s) processed; ${nextState.failedCount} could not be regenerated.`
									: `${nextState.processed} image(s) processed successfully.`,
							metadata: {
								failed: nextState.failedCount,
								generatedVariants: nextState.generatedVariants,
								jobId: job.id,
								processed: nextState.processed,
								removedVariants: nextState.removedVariants,
								status,
								total,
							},
							reopen: true,
							severity:
								nextState.failedCount > 0 ? 'warning' : 'success',
							title:
								nextState.failedCount > 0
									? 'Media regeneration completed with errors'
									: 'Media regeneration complete',
						}
					: {
							message: `${nextState.processed} of ${total} image(s) processed.`,
							metadata: {
								jobId: job.id,
								processed: nextState.processed,
								status: 'processing',
								total,
							},
							severity: 'info',
							title: 'Regenerating media',
						},
				progressCurrent: nextState.processed,
				progressTotal: total,
				state: nextState,
				status,
			};
		},
	};
}
__OMDN_PLATFORM_FILE__

cat > server/modules/media/mediaRepository.js <<'__OMDN_PLATFORM_FILE__'
export default function createMediaRepository(db) {
	async function getSettings() {
		const [[row]] = await db.execute(
			`SELECT accepted_mime_types, image_sizes, max_upload_bytes, max_source_width, max_source_height, max_source_pixels
			 FROM media_settings WHERE id = 1`,
		);
		return normalizeSettings(row);
	}

	async function updateSettings(settings, actorId) {
		await db.execute(
			`UPDATE media_settings SET accepted_mime_types = ?, image_sizes = ?, max_upload_bytes = ?,
			 max_source_width = ?, max_source_height = ?, max_source_pixels = ?, updated_by_user_id = ? WHERE id = 1`,
			[
				JSON.stringify(settings.acceptedMimeTypes),
				JSON.stringify(settings.imageSizes),
				settings.maxUploadBytes,
				settings.maxSourceWidth,
				settings.maxSourceHeight,
				settings.maxSourcePixels,
				actorId,
			],
		);
		return settings;
	}

	async function create(asset) {
		const connection = await db.getConnection();
		try {
			await connection.beginTransaction();
			const [result] = await connection.execute(
				`INSERT INTO media_assets
				 (uuid, uploaded_by_user_id, original_filename, storage_key, mime_type, extension, width, height, byte_size, sha256, default_alt_text, title, caption, description)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
				[
					asset.uuid,
					asset.actorId,
					asset.originalFilename,
					asset.storageKey,
					asset.mimeType,
					asset.extension,
					asset.width,
					asset.height,
					asset.byteSize,
					asset.sha256,
					asset.defaultAltText || null,
					asset.title || null,
					asset.caption || null,
					asset.description || null,
				],
			);
			for (const variant of asset.variants) {
				await connection.execute(
					`INSERT INTO media_variants (media_asset_id, variant_name, storage_key, mime_type, width, height, byte_size)
					 VALUES (?, ?, ?, ?, ?, ?, ?)`,
					[result.insertId, variant.name, variant.storageKey, variant.mimeType, variant.width, variant.height, variant.byteSize],
				);
			}
			await connection.commit();
			return { id: Number(result.insertId), ...asset };
		} catch (error) {
			await connection.rollback();
			throw error;
		} finally {
			connection.release();
		}
	}

	async function list() {
		const [assets] = await db.execute(
			`SELECT
				media_assets.id,
				media_assets.uuid,
				media_assets.original_filename,
				media_assets.mime_type,
				media_assets.width,
				media_assets.height,
				media_assets.byte_size,
				media_assets.default_alt_text,
				media_assets.title,
				media_assets.caption,
				media_assets.description,
				media_assets.created_at,
				media_assets.updated_at,
				EXISTS (
					SELECT 1 FROM media_variants
					WHERE media_variants.media_asset_id = media_assets.id
						AND media_variants.variant_name = 'thumbnail'
				) AS has_thumbnail,
				(
					SELECT COUNT(*) FROM post_revision_media
					WHERE post_revision_media.media_asset_id = media_assets.id
				) AS reference_count
			 FROM media_assets
			 WHERE media_assets.status = 'ready'
			 ORDER BY media_assets.created_at DESC, media_assets.id DESC`,
		);

		return assets.map((asset) => ({
			...asset,
			byte_size: Number(asset.byte_size),
			has_thumbnail: Boolean(asset.has_thumbnail),
			height: Number(asset.height),
			id: Number(asset.id),
			reference_count: Number(asset.reference_count),
			variants: asset.has_thumbnail ? [{ name: 'thumbnail' }] : [],
			width: Number(asset.width),
		}));
	}

	async function getVariantSyncSnapshot() {
		const [[row]] = await db.execute(
			`SELECT COUNT(*) AS total_assets, COALESCE(MAX(id), 0) AS max_asset_id
			 FROM media_assets
			 WHERE status = 'ready'`,
		);
		return {
			maxAssetId: Number(row.max_asset_id),
			totalAssets: Number(row.total_assets),
		};
	}

	async function listReadyAssetsForVariantSync({ afterId = 0, throughId, limit = 20 } = {}) {
		const safeLimit = Math.max(1, Math.min(100, Number(limit) || 20));
		const maximumId = Number.isSafeInteger(Number(throughId)) ? Number(throughId) : Number.MAX_SAFE_INTEGER;
		const [assets] = await db.execute(
			`SELECT id, storage_key, mime_type, extension
			 FROM media_assets
			 WHERE status = 'ready'
				AND id > ?
				AND id <= ?
			 ORDER BY id
			 LIMIT ${safeLimit}`,
			[afterId, maximumId],
		);
		return assets.map((asset) => ({
			extension: asset.extension,
			id: Number(asset.id),
			mimeType: asset.mime_type,
			storageKey: asset.storage_key,
		}));
	}

	async function upsertVariant(assetId, variant) {
		await db.execute(
			`INSERT INTO media_variants (
				media_asset_id, variant_name, storage_key, mime_type, width, height, byte_size
			 ) VALUES (?, ?, ?, ?, ?, ?, ?)
			 ON DUPLICATE KEY UPDATE
				storage_key = VALUES(storage_key),
				mime_type = VALUES(mime_type),
				width = VALUES(width),
				height = VALUES(height),
				byte_size = VALUES(byte_size)`,
			[assetId, variant.name, variant.storageKey, variant.mimeType, variant.width, variant.height, variant.byteSize],
		);
	}

	async function deleteVariantNames(assetId, names) {
		if (names.length === 0) return 0;
		const placeholders = names.map(() => '?').join(', ');
		const [result] = await db.execute(
			`DELETE FROM media_variants
			 WHERE media_asset_id = ? AND variant_name IN (${placeholders})`,
			[assetId, ...names],
		);
		return result.affectedRows;
	}

	async function findMetadata(id) {
		const [[asset]] = await db.execute(
			`SELECT id, extension, original_filename, default_alt_text, title, caption, description
			 FROM media_assets WHERE id = ? AND status = 'ready' LIMIT 1`,
			[id],
		);
		return asset ?? null;
	}

	async function findForImageEdit(id) {
		const [[asset]] = await db.execute(
			`SELECT id, uuid, storage_key, mime_type, extension
			 FROM media_assets WHERE id = ? AND status = 'ready' LIMIT 1`,
			[id],
		);
		return asset ?? null;
	}

	async function updateMetadata(id, metadata) {
		const [result] = await db.execute(
			`UPDATE media_assets
			 SET original_filename = ?, default_alt_text = ?, title = ?, caption = ?, description = ?
			 WHERE id = ? AND status = 'ready'`,
			[
				metadata.filename,
				metadata.defaultAltText || null,
				metadata.title || null,
				metadata.caption || null,
				metadata.description || null,
				id,
			],
		);
		return result.affectedRows;
	}

	async function replaceImage(id, image) {
		const connection = await db.getConnection();
		try {
			await connection.beginTransaction();
			const [result] = await connection.execute(
				`UPDATE media_assets SET width = ?, height = ?, byte_size = ?, sha256 = ?
				 WHERE id = ? AND status = 'ready'`,
				[image.width, image.height, image.byteSize, image.sha256, id],
			);
			if (result.affectedRows === 0) {
				await connection.rollback();
				return 0;
			}
			await connection.execute(`DELETE FROM media_variants WHERE media_asset_id = ?`, [id]);
			for (const variant of image.variants) {
				await connection.execute(
					`INSERT INTO media_variants (media_asset_id, variant_name, storage_key, mime_type, width, height, byte_size)
					 VALUES (?, ?, ?, ?, ?, ?, ?)`,
					[id, variant.name, variant.storageKey, variant.mimeType, variant.width, variant.height, variant.byteSize],
				);
			}
			await connection.commit();
			return 1;
		} catch (error) {
			await connection.rollback();
			throw error;
		} finally {
			connection.release();
		}
	}

	async function findForDeletion(ids) {
		if (ids.length === 0) return [];
		const placeholders = ids.map(() => '?').join(', ');
		const [assets] = await db.execute(
			`SELECT media_assets.id, media_assets.storage_key,
				COUNT(post_revision_media.media_asset_id) AS reference_count
			 FROM media_assets
			 LEFT JOIN post_revision_media ON post_revision_media.media_asset_id = media_assets.id
			 WHERE media_assets.id IN (${placeholders}) AND media_assets.status = 'ready'
			 GROUP BY media_assets.id`,
			ids,
		);
		return assets.map((asset) => ({
			id: Number(asset.id),
			referenceCount: Number(asset.reference_count),
			storageKey: asset.storage_key,
		}));
	}

	async function deleteMany(ids) {
		if (ids.length === 0) return 0;
		const placeholders = ids.map(() => '?').join(', ');
		const [result] = await db.execute(`DELETE FROM media_assets WHERE id IN (${placeholders})`, ids);
		return result.affectedRows;
	}

	async function findFile(id, variantName) {
		if (variantName === 'original') {
			const [[asset]] = await db.execute(
				`SELECT storage_key, mime_type FROM media_assets WHERE id = ? AND status = 'ready'`,
				[id],
			);
			return asset ?? null;
		}
		const [[variant]] = await db.execute(
			`SELECT media_variants.storage_key, media_variants.mime_type
			 FROM media_variants INNER JOIN media_assets ON media_assets.id = media_variants.media_asset_id
			 WHERE media_variants.media_asset_id = ? AND media_variants.variant_name = ? AND media_assets.status = 'ready'`,
			[id, variantName],
		);
		return variant ?? null;
	}

	async function findPublicFile(uuid, variantName) {
		const [[variant]] = await db.execute(
			`SELECT media_variants.storage_key, media_variants.mime_type
			 FROM media_assets
			 INNER JOIN media_variants ON media_variants.media_asset_id = media_assets.id AND media_variants.variant_name = ?
			 WHERE media_assets.uuid = ? AND media_assets.status = 'ready'
			   AND EXISTS (
			     SELECT 1 FROM post_revision_media
			     INNER JOIN post_revision_heads ON post_revision_heads.published_revision_id = post_revision_media.revision_id
			     INNER JOIN posts ON posts.id = post_revision_heads.post_id
			     WHERE post_revision_media.media_asset_id = media_assets.id AND posts.status = 'published' AND posts.trashed_at IS NULL
			   )`,
			[variantName, uuid],
		);
		return variant ?? null;
	}

	return {
		create,
		deleteMany,
		deleteVariantNames,
		findFile,
		findForDeletion,
		findForImageEdit,
		findMetadata,
		findPublicFile,
		getSettings,
		getVariantSyncSnapshot,
		list,
		listReadyAssetsForVariantSync,
		replaceImage,
		updateMetadata,
		updateSettings,
		upsertVariant,
	};
}

function normalizeSettings(row) {
	const parse = (value) => (typeof value === 'string' ? JSON.parse(value) : value);
	return {
		acceptedMimeTypes: parse(row.accepted_mime_types),
		imageSizes: parse(row.image_sizes),
		maxSourceHeight: Number(row.max_source_height),
		maxSourcePixels: Number(row.max_source_pixels),
		maxSourceWidth: Number(row.max_source_width),
		maxUploadBytes: Number(row.max_upload_bytes),
	};
}
__OMDN_PLATFORM_FILE__

cat > server/modules/media/mediaService.js <<'__OMDN_PLATFORM_FILE__'
import { createHash, randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { sanitizeFilename } from '../../../shared/utils/naming.js';

const formats = Object.freeze({
	jpeg: { extension: 'jpg', mimeType: 'image/jpeg' },
	png: { extension: 'png', mimeType: 'image/png' },
});

function storagePrefix(storageKey) {
	return String(storageKey).split('/').slice(0, -1).join('/');
}

function uploadStoragePrefix(uuid, date = new Date()) {
	const year = String(date.getUTCFullYear());
	const month = String(date.getUTCMonth() + 1).padStart(2, '0');
	return `${year}/${month}/${uuid}`;
}

function encoder(format, pipeline) {
	return format.extension === 'jpg'
		? pipeline.jpeg({ quality: 88, mozjpeg: true })
		: pipeline.png({ compressionLevel: 9 });
}

function formatFromAsset(asset) {
	if (asset.mimeType === 'image/jpeg' && asset.extension === 'jpg') return formats.jpeg;
	if (asset.mimeType === 'image/png' && asset.extension === 'png') return formats.png;
	throw new RangeError(`Unsupported stored image format for media asset ${asset.id}`);
}

function sameImageSize(left, right) {
	return left?.fit === right?.fit && left?.height === right?.height && left?.width === right?.width;
}

function createVariantSyncPlan(previousSizes, nextSizes) {
	const previousByName = new Map(previousSizes.map((size) => [size.name, size]));
	const nextByName = new Map(nextSizes.map((size) => [size.name, size]));
	return {
		generate: nextSizes.filter((size) => !sameImageSize(previousByName.get(size.name), size)),
		remove: previousSizes.filter((size) => !nextByName.has(size.name)).map((size) => size.name),
	};
}

async function inspectImage(file, settings) {
	if (!file) throw new RangeError('Choose an image to upload');
	if (file.size > settings.maxUploadBytes) throw new RangeError('The image exceeds the configured upload limit');

	let metadata;
	try {
		metadata = await sharp(file.buffer, { limitInputPixels: settings.maxSourcePixels }).metadata();
	} catch {
		throw new RangeError('The uploaded file is not a valid JPEG or PNG image');
	}

	const format = formats[metadata.format];
	if (!format || !settings.acceptedMimeTypes.includes(format.mimeType)) throw new RangeError('That image format is not accepted');
	if (!metadata.width || !metadata.height || metadata.width > settings.maxSourceWidth || metadata.height > settings.maxSourceHeight) {
		throw new RangeError('The image dimensions exceed the configured limits');
	}
	return { format, metadata };
}

async function createVariant(buffer, format, size, prefix, { limitInputPixels } = {}) {
	const sharpOptions = limitInputPixels === undefined ? {} : { limitInputPixels };
	const processed = await encoder(
		format,
		sharp(buffer, sharpOptions)
			.rotate()
			.resize({ fit: size.fit, height: size.height, withoutEnlargement: true, width: size.width }),
	).toBuffer({ resolveWithObject: true });

	return {
		data: processed.data,
		variant: {
			byteSize: processed.data.length,
			height: processed.info.height,
			mimeType: format.mimeType,
			name: size.name,
			storageKey: `${prefix}/${size.name}.${format.extension}`,
			width: processed.info.width,
		},
	};
}

async function processImage(buffer, format, settings, prefix) {
	const original = await encoder(format, sharp(buffer, { limitInputPixels: settings.maxSourcePixels }).rotate()).toBuffer({ resolveWithObject: true });
	const storageKey = `${prefix}/original.${format.extension}`;
	const variants = [];
	const variantFiles = [];

	for (const size of settings.imageSizes) {
		const generated = await createVariant(buffer, format, size, prefix, { limitInputPixels: settings.maxSourcePixels });
		variantFiles.push({ data: generated.data, storageKey: generated.variant.storageKey });
		variants.push(generated.variant);
	}

	return {
		byteSize: original.data.length,
		height: original.info.height,
		originalData: original.data,
		sha256: createHash('sha256').update(original.data).digest(),
		storageKey,
		variantFiles,
		variants,
		width: original.info.width,
	};
}

export default function createMediaService(repository, storage) {
	async function upload(file, actorId, defaultAltText = '') {
		const settings = await repository.getSettings();
		const { format } = await inspectImage(file, settings);
		const uuid = randomUUID();
		const prefix = uploadStoragePrefix(uuid);

		try {
			const processed = await processImage(file.buffer, format, settings, prefix);
			await storage.write(processed.storageKey, processed.originalData);
			for (const variantFile of processed.variantFiles) await storage.write(variantFile.storageKey, variantFile.data);

			return await repository.create({
				actorId,
				byteSize: processed.byteSize,
				caption: '',
				defaultAltText,
				description: '',
				extension: format.extension,
				height: processed.height,
				mimeType: format.mimeType,
				originalFilename: sanitizeFilename(file.originalname, {
					extension: format.extension,
					fallback: `image-${uuid.slice(0, 8)}`,
				}),
				sha256: processed.sha256,
				storageKey: processed.storageKey,
				title: '',
				uuid,
				variants: processed.variants,
				width: processed.width,
			});
		} catch (error) {
			await storage.deletePrefix(prefix);
			throw error;
		}
	}

	async function updateMetadata(id, input) {
		const asset = await repository.findMetadata(id);
		if (!asset) return null;
		const filename = sanitizeFilename(input.filename, { extension: asset.extension, fallback: `image-${id}` });
		await repository.updateMetadata(id, {
			caption: input.caption,
			defaultAltText: input.defaultAltText,
			description: input.description,
			filename,
			title: input.title,
		});
		return {
			caption: input.caption,
			default_alt_text: input.defaultAltText,
			description: input.description,
			id,
			original_filename: filename,
			title: input.title,
		};
	}

	async function replaceImage(id, file) {
		const asset = await repository.findForImageEdit(id);
		if (!asset) return null;
		const settings = await repository.getSettings();
		const { format } = await inspectImage(file, settings);
		if (format.extension !== asset.extension || format.mimeType !== asset.mime_type) {
			throw new RangeError('Edited images must keep their original JPEG or PNG format');
		}

		const prefix = storagePrefix(asset.storage_key);
		const processed = await processImage(file.buffer, format, settings, prefix);
		await storage.replace(processed.storageKey, processed.originalData);
		for (const variantFile of processed.variantFiles) await storage.replace(variantFile.storageKey, variantFile.data);
		const updated = await repository.replaceImage(id, {
			byteSize: processed.byteSize,
			height: processed.height,
			sha256: processed.sha256,
			variants: processed.variants,
			width: processed.width,
		});
		if (!updated) return null;
		return { byte_size: processed.byteSize, height: processed.height, id, width: processed.width };
	}

	async function updateSettings(nextSettings, actorId) {
		const previousSettings = await repository.getSettings();
		const plan = createVariantSyncPlan(previousSettings.imageSizes, nextSettings.imageSizes);
		await repository.updateSettings(nextSettings, actorId);

		if (plan.generate.length === 0 && plan.remove.length === 0) {
			return { settings: nextSettings, sync: null };
		}

		const snapshot = await repository.getVariantSyncSnapshot();
		return {
			settings: nextSettings,
			sync: {
				generate: plan.generate,
				maxAssetId: snapshot.maxAssetId,
				remove: plan.remove,
				totalAssets: snapshot.totalAssets,
			},
		};
	}

	async function syncVariantBatch({ batchSize = 20, generate = [], lastAssetId = 0, maxAssetId, remove = [] }) {
		const assets = await repository.listReadyAssetsForVariantSync({
			afterId: lastAssetId,
			limit: batchSize,
			throughId: maxAssetId,
		});
		let generatedVariants = 0;
		let removedVariants = 0;
		let failedCount = 0;
		const failedAssetIds = [];
		let nextLastAssetId = lastAssetId;

		for (const asset of assets) {
			nextLastAssetId = asset.id;
			try {
				const original = await storage.read(asset.storageKey);
				const format = formatFromAsset(asset);
				const prefix = storagePrefix(asset.storageKey);

				for (const size of generate) {
					const generated = await createVariant(original, format, size, prefix, { limitInputPixels: false });
					await storage.replace(generated.variant.storageKey, generated.data);
					await repository.upsertVariant(asset.id, generated.variant);
					generatedVariants += 1;
				}

				for (const name of remove) await storage.delete(`${prefix}/${name}.${asset.extension}`);
				removedVariants += await repository.deleteVariantNames(asset.id, remove);
			} catch (error) {
				failedCount += 1;
				failedAssetIds.push(asset.id);
				console.error('Unable to synchronize media variants for asset', {
					assetId: asset.id,
					error: error.message,
				});
			}
		}

		return {
			assetsProcessed: assets.length,
			done: assets.length < batchSize,
			failedAssetIds,
			failedCount,
			generatedVariants,
			lastAssetId: nextLastAssetId,
			removedVariants,
		};
	}

	async function deleteMany(ids) {
		const uniqueIds = [...new Set(ids)];
		const assets = await repository.findForDeletion(uniqueIds);
		const blocked = assets.filter(({ referenceCount }) => referenceCount > 0);
		const removable = assets.filter(({ referenceCount }) => referenceCount === 0);
		const removableIds = removable.map(({ id }) => id);
		if (removableIds.length > 0) {
			await repository.deleteMany(removableIds);
			for (const asset of removable) await storage.deletePrefix(storagePrefix(asset.storageKey));
		}
		return {
			blocked: blocked.map(({ id, referenceCount }) => ({ id, referenceCount })),
			deletedIds: removableIds,
			notFoundIds: uniqueIds.filter((id) => !assets.some((asset) => asset.id === id)),
		};
	}

	return {
		deleteMany,
		replaceImage,
		syncVariantBatch,
		updateMetadata,
		updateSettings,
		upload,
	};
}
__OMDN_PLATFORM_FILE__

cat > server/modules/media/mediaController.js <<'__OMDN_PLATFORM_FILE__'
import { z } from 'zod';
import { supportedImageMimeTypes, supportedImageTypes } from './mediaPolicy.js';

const sizeSchema = z
	.object({
		fit: z.enum(['cover', 'inside']),
		height: z.number().int().min(16).max(8000),
		name: z.string().trim().min(1).max(40).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u),
		width: z.number().int().min(16).max(8000),
	})
	.strict();

const settingsSchema = z
	.object({
		acceptedMimeTypes: z.array(z.enum(supportedImageMimeTypes)).min(1),
		imageSizes: z.array(sizeSchema).min(1).max(12),
		maxSourceHeight: z.number().int().min(16).max(30000),
		maxSourcePixels: z.number().int().min(256).max(100_000_000),
		maxSourceWidth: z.number().int().min(16).max(30000),
		maxUploadBytes: z.number().int().min(1024).max(50 * 1024 * 1024),
	})
	.strict()
	.superRefine((settings, context) => {
		if (new Set(settings.acceptedMimeTypes).size !== settings.acceptedMimeTypes.length) {
			context.addIssue({ code: 'custom', message: 'Accepted formats must be unique', path: ['acceptedMimeTypes'] });
		}
		if (new Set(settings.imageSizes.map(({ name }) => name)).size !== settings.imageSizes.length) {
			context.addIssue({ code: 'custom', message: 'Image size names must be unique', path: ['imageSizes'] });
		}
	});

const metadataSchema = z
	.object({
		caption: z.string().trim().max(2000).default(''),
		defaultAltText: z.string().trim().max(500).default(''),
		description: z.string().trim().max(5000).default(''),
		filename: z.string().trim().min(1).max(255),
		title: z.string().trim().max(255).default(''),
	})
	.strict();

const bulkDeleteSchema = z.object({ ids: z.array(z.number().int().positive()).min(1).max(200) }).strict();

function canUseMedia(req) {
	return req.auth.permissions.some((permission) =>
		['posts.create', 'posts.edit_own', 'posts.edit_all', 'settings.manage'].includes(permission),
	);
}

function canManageMedia(req) {
	return req.auth.permissions.includes('settings.manage');
}

function parseId(value) {
	const id = Number(value);
	return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export default function createMediaController(repository, service, storage, { jobs = null } = {}) {
	return {
		async file(req, res, next) {
			if (!canUseMedia(req)) return res.status(403).json({ status: false, message: 'Forbidden' });
			try {
				const record = await repository.findFile(Number(req.params.id), req.params.variant);
				if (!record) return res.status(404).json({ status: false, message: 'Image not found' });
				res.type(record.mime_type).set('Cache-Control', 'private, max-age=3600');
				return res.send(await storage.read(record.storage_key));
			} catch (error) {
				return next(error);
			}
		},

		async list(req, res, next) {
			if (!canUseMedia(req)) return res.status(403).json({ status: false, message: 'Forbidden' });
			try {
				return res.json({ status: true, data: await repository.list() });
			} catch (error) {
				return next(error);
			}
		},

		async settings(req, res, next) {
			if (!canManageMedia(req)) return res.status(403).json({ status: false, message: 'Forbidden' });
			try {
				return res.json({ status: true, data: { ...(await repository.getSettings()), supportedImageTypes } });
			} catch (error) {
				return next(error);
			}
		},

		async updateSettings(req, res, next) {
			if (!canManageMedia(req)) return res.status(403).json({ status: false, message: 'Forbidden' });
			const input = settingsSchema.safeParse(req.body);
			if (!input.success) {
				return res.status(400).json({
					status: false,
					message: 'Invalid media settings',
					errors: input.error.flatten().fieldErrors,
				});
			}

			try {
				const result = await service.updateSettings(input.data, req.auth.user.id);
				let job = null;

				if (result.sync?.totalAssets > 0) {
					if (!jobs) throw new Error('Background jobs are not available');
					job = await jobs.enqueue({
						createdByUserId: req.auth.user.id,
						groupKey: 'media.variant-sync',
						notification: {
							actionUrl: '/admin/settings/media',
							audience: 'user',
							message: `${result.sync.totalAssets} existing image(s) will be synchronized in the background.`,
							metadata: {
								processed: 0,
								status: 'pending',
								total: result.sync.totalAssets,
							},
							severity: 'info',
							title: 'Media regeneration queued',
						},
						payload: {
							generate: result.sync.generate,
							maxAssetId: result.sync.maxAssetId,
							remove: result.sync.remove,
							totalAssets: result.sync.totalAssets,
						},
						progressTotal: result.sync.totalAssets,
						type: 'media.variant-sync',
					});
				}

				return res.status(job ? 202 : 200).json({
					status: true,
					message: job
						? 'Media settings saved. Existing images will be regenerated in the background.'
						: 'Media settings saved',
					data: result.settings,
					job: job ? { id: job.id, status: job.status } : null,
				});
			} catch (error) {
				return next(error);
			}
		},

		async updateMetadata(req, res, next) {
			if (!canManageMedia(req)) return res.status(403).json({ status: false, message: 'Forbidden' });
			const id = parseId(req.params.id);
			if (!id) return res.status(400).json({ status: false, message: 'Invalid image id' });
			const input = metadataSchema.safeParse(req.body);
			if (!input.success) {
				return res.status(400).json({ status: false, message: 'Invalid image metadata', errors: input.error.flatten().fieldErrors });
			}
			try {
				const asset = await service.updateMetadata(id, input.data);
				if (!asset) return res.status(404).json({ status: false, message: 'Image not found' });
				return res.json({ status: true, message: 'Image metadata updated', data: asset });
			} catch (error) {
				return next(error);
			}
		},

		async replaceImage(req, res, next) {
			if (!canManageMedia(req)) return res.status(403).json({ status: false, message: 'Forbidden' });
			const id = parseId(req.params.id);
			if (!id) return res.status(400).json({ status: false, message: 'Invalid image id' });
			try {
				const asset = await service.replaceImage(id, req.file);
				if (!asset) return res.status(404).json({ status: false, message: 'Image not found' });
				return res.json({ status: true, message: 'Image updated and variants regenerated', data: asset });
			} catch (error) {
				if (error instanceof RangeError) return res.status(400).json({ status: false, message: error.message });
				return next(error);
			}
		},

		async deleteOne(req, res, next) {
			if (!canManageMedia(req)) return res.status(403).json({ status: false, message: 'Forbidden' });
			const id = parseId(req.params.id);
			if (!id) return res.status(400).json({ status: false, message: 'Invalid image id' });
			try {
				const result = await service.deleteMany([id]);
				if (result.notFoundIds.length > 0) return res.status(404).json({ status: false, message: 'Image not found' });
				if (result.blocked.length > 0) {
					return res.status(409).json({
						status: false,
						message: 'This image is used by post revisions and cannot be deleted',
						data: result,
					});
				}
				return res.json({ status: true, message: 'Image deleted', data: result });
			} catch (error) {
				return next(error);
			}
		},

		async bulkDelete(req, res, next) {
			if (!canManageMedia(req)) return res.status(403).json({ status: false, message: 'Forbidden' });
			const input = bulkDeleteSchema.safeParse(req.body);
			if (!input.success) return res.status(400).json({ status: false, message: 'Choose one or more valid images' });
			try {
				const result = await service.deleteMany(input.data.ids);
				return res.json({
					status: true,
					message:
						result.blocked.length > 0
							? `${result.deletedIds.length} image(s) deleted; ${result.blocked.length} image(s) are still in use`
							: `${result.deletedIds.length} image(s) deleted`,
					data: result,
				});
			} catch (error) {
				return next(error);
			}
		},

		async upload(req, res, next) {
			if (!canUseMedia(req)) return res.status(403).json({ status: false, message: 'Forbidden' });
			try {
				const defaultAltText = String(req.body?.defaultAltText ?? '').trim();
				if (defaultAltText.length > 500) return res.status(400).json({ status: false, message: 'Alt text is too long' });
				const asset = await service.upload(req.file, req.auth.user.id, defaultAltText);
				return res.status(201).json({ status: true, data: { id: asset.id, uuid: asset.uuid } });
			} catch (error) {
				if (error instanceof RangeError) return res.status(400).json({ status: false, message: error.message });
				return next(error);
			}
		},
	};
}
__OMDN_PLATFORM_FILE__

cat > server/modules/admin/adminModule.js <<'__OMDN_PLATFORM_FILE__'
import createAdminAccessController from '#server/modules/admin/access/adminAccessController';
import createAdminAccessRepository from '#server/modules/admin/access/adminAccessRepository';
import createAdminAccessService from '#server/modules/admin/access/adminAccessService';
import createAdminRoutes from '#server/modules/admin/adminRoutes';
import createArticleController from '#server/modules/admin/articles/createArticleController';
import createArticleRepository from '#server/modules/admin/articles/createArticleRepository';
import createArticleService from '#server/modules/admin/articles/createArticleService';
import createAdminContentTypeController from '#server/modules/admin/contentTypes/adminContentTypeController';
import createAdminContentTypeRepository from '#server/modules/admin/contentTypes/adminContentTypeRepository';
import createEditPostController from '#server/modules/admin/posts/editPostController';
import createEditPostRepository from '#server/modules/admin/posts/editPostRepository';
import createPostLifecycleController from '#server/modules/admin/posts/postLifecycleController';
import createPostLifecycleRepository from '#server/modules/admin/posts/postLifecycleRepository';
import createRecipeController from '#server/modules/admin/recipes/createRecipeController';
import createRecipeRepository from '#server/modules/admin/recipes/createRecipeRepository';
import createRecipeService from '#server/modules/admin/recipes/createRecipeService';
import createTestAdminAccessController from '#server/modules/admin/testAccess/testAdminAccessController';
import createTestAdminAccessService from '#server/modules/admin/testAccess/testAdminAccessService';
import createLocalMediaStorage from '#server/modules/media/localMediaStorage';
import createMediaController from '#server/modules/media/mediaController';
import createMediaRepository from '#server/modules/media/mediaRepository';
import createMediaService from '#server/modules/media/mediaService';

export default function createAdminModule(db, config, { jobs = null } = {}) {
	const testAdminAccessService = createTestAdminAccessService();
	const testAdminAccessController = createTestAdminAccessController(testAdminAccessService);
	const adminAccessController = createAdminAccessController(createAdminAccessService(createAdminAccessRepository(db)));
	const recipeController = createRecipeController(createRecipeService(createRecipeRepository(db)));
	const articleController = createArticleController(createArticleService(createArticleRepository(db)));
	const contentTypeController = createAdminContentTypeController(createAdminContentTypeRepository(db));
	const editPostRepository = createEditPostRepository(db);
	const editPostController = createEditPostController(editPostRepository, {
		article: createArticleService(async (record) => record),
		recipe: createRecipeService(async (record) => record),
	});
	const postLifecycleController = createPostLifecycleController(editPostRepository, createPostLifecycleRepository(db));
	const mediaRepository = createMediaRepository(db);
	const mediaStorage = createLocalMediaStorage(config?.mediaStoragePath ?? 'storage/media');
	const mediaController = createMediaController(
		mediaRepository,
		createMediaService(mediaRepository, mediaStorage),
		mediaStorage,
		{ jobs },
	);

	return createAdminRoutes({
		adminAccessController,
		articleController,
		contentTypeController,
		editPostController,
		mediaController,
		postLifecycleController,
		recipeController,
		testAdminAccessController,
	});
}
__OMDN_PLATFORM_FILE__

cat > server/application/createApplicationServices.js <<'__OMDN_PLATFORM_FILE__'
import createMailService from '#server/mail/createMailService';
import createSessionMiddleware from '#server/middleware/sessionMiddleware';
import createDeletedAccountCleanupRepository from '#server/modules/account/deletedAccountCleanup/deletedAccountCleanupRepository';
import createDeletedAccountCleanupWorker from '#server/modules/account/deletedAccountCleanup/deletedAccountCleanupWorker';
import createAdminAccessRepository from '#server/modules/admin/access/adminAccessRepository';
import createAuthEventOutboxRepository from '#server/modules/auth/shared/events/authEventOutboxRepository';
import createAuthEventOutboxWorker from '#server/modules/auth/shared/events/authEventOutboxWorker';
import createAuthEventRepository from '#server/modules/auth/shared/events/authEventRepository';
import createAuthEventService from '#server/modules/auth/shared/events/authEventService';
import requireAuth from '#server/modules/auth/shared/middleware/requireAuth';
import createMySqlRateLimitStore from '#server/modules/auth/shared/middleware/mySqlRateLimitStore';
import resolvePrincipal from '#server/modules/auth/shared/middleware/resolvePrincipal';
import createContentTypeSettingsRepository from '#server/modules/content/contentTypeSettingsRepository';
import createPublicArticleRepository from '#server/modules/content/articles/publicArticleRepository';
import createPublicArticleService from '#server/modules/content/articles/publicArticleService';
import createPublicationScheduleRepository from '#server/modules/content/publication/publicationScheduleRepository';
import createPublicationScheduleWorker from '#server/modules/content/publication/publicationScheduleWorker';
import createPublicRecipeRepository from '#server/modules/content/recipes/publicRecipeRepository';
import createPublicRecipeService from '#server/modules/content/recipes/publicRecipeService';
import createJobRegistry from '#server/modules/jobs/jobRegistry';
import createJobRepository from '#server/modules/jobs/jobRepository';
import createJobService from '#server/modules/jobs/jobService';
import createJobWorker from '#server/modules/jobs/jobWorker';
import createMediaVariantSyncJob from '#server/modules/jobs/handlers/mediaVariantSyncJob';
import createLocalMediaStorage from '#server/modules/media/localMediaStorage';
import createMediaRepository from '#server/modules/media/mediaRepository';
import createMediaService from '#server/modules/media/mediaService';
import createNotificationRepository from '#server/modules/notifications/notificationRepository';
import createNotificationService from '#server/modules/notifications/notificationService';

export default function createApplicationServices(db, config) {
	const session = createSessionMiddleware(db, config.session);
	const authEventRepository = createAuthEventRepository(db);
	const authEventOutboxRepository = createAuthEventOutboxRepository(db);
	const authEventService = createAuthEventService(authEventOutboxRepository);
	const authEventOutboxWorker = createAuthEventOutboxWorker({
		authEventRepository,
		outboxRepository: authEventOutboxRepository,
	});
	const deletedAccountCleanupRepository = createDeletedAccountCleanupRepository(db);
	const deletedAccountCleanupWorker = createDeletedAccountCleanupWorker({ repository: deletedAccountCleanupRepository });
	const mail = createMailService(config);
	const publicRecipes = createPublicRecipeService(createPublicRecipeRepository(db));
	const publicArticles = createPublicArticleService(createPublicArticleRepository(db));
	const contentTypeSettings = createContentTypeSettingsRepository(db);
	const adminAccessRepository = createAdminAccessRepository(db);
	const mediaRepository = createMediaRepository(db);
	const mediaStorage = createLocalMediaStorage(config?.mediaStoragePath ?? 'storage/media');
	const mediaService = createMediaService(mediaRepository, mediaStorage);
	const notificationRepository = createNotificationRepository(db);
	const notifications = createNotificationService(notificationRepository);
	const jobRepository = createJobRepository(db);
	const jobs = createJobService(jobRepository, notifications);
	const jobRegistry = createJobRegistry({
		'media.variant-sync': createMediaVariantSyncJob(mediaService),
	});
	const backgroundJobWorker = createJobWorker({
		notifications,
		registry: jobRegistry,
		repository: jobRepository,
	});
	const publicationScheduleWorker = createPublicationScheduleWorker({
		repository: createPublicationScheduleRepository(db),
	});

	const framework = Object.freeze({
		adminAccess: Object.freeze({
			listRoles: adminAccessRepository.listRoles,
			listUsers: adminAccessRepository.listUsers,
		}),
		contentTypeSettings,
		media: Object.freeze({ list: mediaRepository.list }),
		publicArticles,
		publicBaseUrl: config.publicBaseUrl,
		publicRecipes,
	});

	return Object.freeze({
		authenticated: requireAuth(db),
		authEventService,
		createRateLimitStore: (namespace) => createMySqlRateLimitStore(db, namespace),
		framework,
		jobs,
		mail,
		notifications,
		publicArticles,
		publicRecipes,
		resolvePrincipal: resolvePrincipal(db),
		session,
		workers: Object.freeze([
			authEventOutboxWorker,
			deletedAccountCleanupWorker,
			publicationScheduleWorker,
			backgroundJobWorker,
		]),
	});
}
__OMDN_PLATFORM_FILE__

cat > src/api/notificationApi.js <<'__OMDN_PLATFORM_FILE__'
import { requestApi } from './authApi';

export const getNotifications = () => requestApi('/api/notifications');
export const markNotification = ({ id, ...state }) =>
	requestApi(`/api/notifications/${id}`, {
		body: JSON.stringify(state),
		method: 'PATCH',
	});
export const markAllNotificationsRead = () =>
	requestApi('/api/notifications/read-all', { method: 'POST' });
__OMDN_PLATFORM_FILE__

cat > src/query/notificationQuery.js <<'__OMDN_PLATFORM_FILE__'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
	getNotifications,
	markAllNotificationsRead,
	markNotification,
} from '../api/notificationApi';

export const notificationsQueryKey = Object.freeze(['notifications']);

export function useNotifications(options = {}) {
	return useQuery({
		meta: { private: true },
		queryKey: notificationsQueryKey,
		queryFn: async () => {
			const result = await getNotifications();
			if (!result.ok) throw new Error(result.body?.message ?? 'Unable to load notifications');
			return result.body.data;
		},
		refetchInterval: (query) => {
			const items = query.state.data?.items ?? [];
			const active = items.some((item) => ['pending', 'processing', 'retrying'].includes(item.metadata?.status));
			return active ? 3000 : 15000;
		},
		refetchIntervalInBackground: false,
		...options,
	});
}

export function useMarkNotification() {
	const client = useQueryClient();
	return useMutation({
		mutationFn: markNotification,
		onSuccess: (result) => (result.ok ? client.invalidateQueries({ queryKey: notificationsQueryKey }) : undefined),
	});
}

export function useMarkAllNotificationsRead() {
	const client = useQueryClient();
	return useMutation({
		mutationFn: markAllNotificationsRead,
		onSuccess: (result) => (result.ok ? client.invalidateQueries({ queryKey: notificationsQueryKey }) : undefined),
	});
}
__OMDN_PLATFORM_FILE__

cat > src/notifications/NotificationProvider.jsx <<'__OMDN_PLATFORM_FILE__'
import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { Link } from 'react-router';
import useHydrated from '../hooks/useHydrated';
import {
	useMarkAllNotificationsRead,
	useMarkNotification,
	useNotifications,
} from '../query/notificationQuery';

const NotificationContext = createContext(null);
const guestDismissedKey = 'omdn.dismissed-public-notifications';

function readGuestDismissed() {
	if (typeof window === 'undefined') return new Set();
	try {
		const value = JSON.parse(window.localStorage.getItem(guestDismissedKey) ?? '[]');
		return new Set(Array.isArray(value) ? value.map(Number) : []);
	} catch {
		return new Set();
	}
}

function severityClass(severity) {
	if (severity === 'error') return 'border-destructive/50 bg-destructive/10';
	if (severity === 'warning') return 'border-amber-500/50 bg-amber-500/10';
	if (severity === 'success') return 'border-emerald-500/50 bg-emerald-500/10';
	return 'border-border bg-background';
}

function NotificationViewport({ items, dismiss }) {
	const visible = items.filter((item) => !item.readAt).slice(0, 3);
	if (visible.length === 0) return null;

	return (
		<div className="pointer-events-none fixed bottom-4 right-4 z-[120] grid w-[min(24rem,calc(100vw-2rem))] gap-3" aria-live="polite">
			{visible.map((item) => (
				<section className={`pointer-events-auto rounded-lg border p-4 shadow-lg ${severityClass(item.severity)}`} key={item.id}>
					<div className="flex items-start justify-between gap-3">
						<div className="grid gap-1">
							<strong>{item.title}</strong>
							<p className="text-sm text-muted-foreground">{item.message}</p>
						</div>
						{item.dismissible && (
							<button className="text-sm text-muted-foreground hover:text-foreground" type="button" onClick={() => dismiss(item)}>
								Dismiss
							</button>
						)}
					</div>
					{item.actionUrl && (
						<Link className="mt-2 inline-block text-sm font-medium underline" to={item.actionUrl}>
							Open
						</Link>
					)}
				</section>
			))}
		</div>
	);
}

export function useNotificationCenterOptional() {
	return useContext(NotificationContext);
}

export function useNotificationCenter() {
	const value = useNotificationCenterOptional();
	if (!value) throw new Error('useNotificationCenter must be used inside NotificationProvider');
	return value;
}

export default function NotificationProvider({ children }) {
	const hydrated = useHydrated();
	const query = useNotifications({ enabled: hydrated });
	const markMutation = useMarkNotification();
	const markAllMutation = useMarkAllNotificationsRead();
	const [guestDismissed, setGuestDismissed] = useState(() => readGuestDismissed());
	const authenticated = Boolean(query.data?.authenticated);
	const rawItems = query.data?.items ?? [];
	const items = authenticated ? rawItems : rawItems.filter((item) => !guestDismissed.has(item.id));

	const dismiss = useCallback(
		async (item) => {
			if (authenticated) {
				await markMutation.mutateAsync({ dismissed: true, id: item.id });
				return;
			}
			setGuestDismissed((current) => {
				const next = new Set(current);
				next.add(item.id);
				window.localStorage.setItem(guestDismissedKey, JSON.stringify([...next]));
				return next;
			});
		},
		[authenticated, markMutation],
	);

	const markRead = useCallback(
		(item) => (authenticated && !item.readAt ? markMutation.mutateAsync({ id: item.id, read: true }) : Promise.resolve()),
		[authenticated, markMutation],
	);

	const markAllRead = useCallback(
		() => (authenticated ? markAllMutation.mutateAsync() : Promise.resolve()),
		[authenticated, markAllMutation],
	);

	const value = useMemo(
		() => ({
			authenticated,
			dismiss,
			items,
			markAllRead,
			markRead,
			refresh: query.refetch,
			unreadCount: items.filter((item) => !item.readAt).length,
		}),
		[authenticated, dismiss, items, markAllRead, markRead, query.refetch],
	);

	return (
		<NotificationContext.Provider value={value}>
			{children}
			<NotificationViewport dismiss={dismiss} items={items} />
		</NotificationContext.Provider>
	);
}
__OMDN_PLATFORM_FILE__

cat > src/notifications/NotificationBell.jsx <<'__OMDN_PLATFORM_FILE__'
import { useState } from 'react';
import { BellIcon } from 'lucide-react';
import { Link } from 'react-router';
import { useNotificationCenterOptional } from './NotificationProvider';

export default function NotificationBell() {
	const center = useNotificationCenterOptional();
	const [open, setOpen] = useState(false);
	if (!center) return null;
	const { dismiss, items, markAllRead, unreadCount } = center;

	async function toggle() {
		const next = !open;
		setOpen(next);
		if (next && unreadCount > 0) await markAllRead();
	}

	return (
		<div className="relative">
			<button className="relative grid size-8 place-items-center rounded-md hover:bg-background/10" type="button" aria-label="Notifications" aria-expanded={open} onClick={toggle}>
				<BellIcon className="size-4" aria-hidden="true" />
				{unreadCount > 0 && (
					<span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-destructive px-1 text-center text-[10px] leading-4 text-destructive-foreground">
						{unreadCount > 99 ? '99+' : unreadCount}
					</span>
				)}
			</button>

			{open && (
				<div className="absolute right-0 top-10 z-[130] w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-lg border bg-background text-foreground shadow-xl">
					<div className="border-b px-4 py-3 font-semibold">Notifications</div>
					<div className="max-h-[70vh] overflow-y-auto">
						{items.length === 0 && <p className="px-4 py-6 text-sm text-muted-foreground">No notifications.</p>}
						{items.map((item) => (
							<div className="grid gap-1 border-b px-4 py-3 last:border-b-0" key={item.id}>
								<div className="flex items-start justify-between gap-3">
									<strong className="text-sm">{item.title}</strong>
									{item.dismissible && (
										<button className="text-xs text-muted-foreground hover:text-foreground" type="button" onClick={() => dismiss(item)}>
											Dismiss
										</button>
									)}
								</div>
								<p className="text-sm text-muted-foreground">{item.message}</p>
								{item.metadata?.total > 0 && ['pending', 'processing', 'retrying'].includes(item.metadata?.status) && (
									<div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
										<div className="h-full bg-primary transition-[width]" style={{ width: `${Math.min(100, (Number(item.metadata.processed ?? 0) / Number(item.metadata.total)) * 100)}%` }} />
									</div>
								)}
								{item.actionUrl && (
									<Link className="text-xs font-medium underline" to={item.actionUrl} onClick={() => setOpen(false)}>
										Open
									</Link>
								)}
							</div>
						))}
					</div>
				</div>
			)}
		</div>
	);
}
__OMDN_PLATFORM_FILE__

cat > src/root.jsx <<'__OMDN_PLATFORM_FILE__'
import { isRouteErrorResponse, Links, Meta, Outlet, Scripts, ScrollRestoration, useRouteError } from 'react-router';

import NotificationProvider from './notifications/NotificationProvider';
import ServerStateProvider from './query/ServerStateProvider';

import './index.css';

export function links() {
	return [{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }];
}

export function meta() {
	return [{ title: 'omdn' }];
}

export default function Root() {
	return (
		<html lang="en">
			<head>
				<meta charSet="UTF-8" />
				<meta name="viewport" content="width=device-width, initial-scale=1.0" />
				<Meta />
				<Links />
			</head>
			<body>
				<ServerStateProvider>
					<NotificationProvider>
						<Outlet />
					</NotificationProvider>
				</ServerStateProvider>
				<ScrollRestoration />
				<Scripts />
			</body>
		</html>
	);
}

export function ErrorBoundary() {
	const error = useRouteError();
	const notFound = isRouteErrorResponse(error) && error.status === 404;
	return <ErrorDocument notFound={notFound} />;
}

export function ErrorDocument({ notFound }) {
	return (
		<html lang="en">
			<head>
				<meta charSet="UTF-8" />
				<meta name="viewport" content="width=device-width, initial-scale=1.0" />
				<title>{notFound ? 'Page not found' : 'Unexpected error'}</title>
				<link rel="icon" type="image/svg+xml" href="/favicon.svg" />
			</head>
			<body>
				<main>
					<h1>{notFound ? 'Page not found' : 'Something went wrong'}</h1>
					{!notFound && <p>Please try again later.</p>}
				</main>
			</body>
		</html>
	);
}
__OMDN_PLATFORM_FILE__

cat > src/components/admin/AdminBar.jsx <<'__OMDN_PLATFORM_FILE__'
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router';

import { logout } from '../../api/authApi';
import NotificationBell from '../../notifications/NotificationBell';
import { currentAccountQueryKey, unauthenticatedAccount } from '../../query/currentAccountQuery';

export default function AdminBar({ account }) {
	const location = useLocation();
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const [message, setMessage] = useState('');
	const [submitting, setSubmitting] = useState(false);

	if (!account?.authenticated) return null;
	const insideAdmin = location.pathname.startsWith('/admin');

	async function handleLogout() {
		setMessage('');
		setSubmitting(true);
		try {
			const result = await logout();
			if (!result.ok) {
				setMessage(result.body?.message ?? 'Logout failed');
				return;
			}
			queryClient.removeQueries({ predicate: (query) => query.meta?.private === true });
			queryClient.setQueryData(currentAccountQueryKey, unauthenticatedAccount);
			navigate('/omdn-admin', { replace: true });
		} catch (error) {
			setMessage(error.message || 'Unable to contact the server');
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<>
			<header className="sticky top-0 z-50 flex min-h-10 items-center justify-between border-b bg-foreground px-4 text-sm text-background">
				<nav aria-label="Administration toolbar" className="flex items-center gap-4">
					<Link className="font-semibold" to="/admin">O Melhor do Natal</Link>
					<Link to={insideAdmin ? '/' : '/admin'}>{insideAdmin ? 'View website' : 'Dashboard'}</Link>
				</nav>

				<div className="flex items-center gap-4">
					<NotificationBell />
					<Link to="/admin/profile">{account.user.displayName || account.user.email}</Link>
					<button disabled={submitting} type="button" onClick={handleLogout}>
						{submitting ? 'Logging out…' : 'Logout'}
					</button>
				</div>
			</header>

			{message && <p className="border-b bg-destructive px-4 py-2 text-sm text-destructive-foreground" role="alert">{message}</p>}
		</>
	);
}
__OMDN_PLATFORM_FILE__

cat > server/modules/jobs/jobWorker.test.js <<'__OMDN_PLATFORM_FILE__'
import { describe, expect, it, vi } from 'vitest';
import createJobWorker from './jobWorker';

describe('background job worker', () => {
	it('checkpoints resumable jobs and updates their notification', async () => {
		const job = {
			attempts: 0,
			id: 12,
			maxAttempts: 5,
			notificationId: 8,
			payload: {},
			progressCurrent: 0,
			progressTotal: 10,
			state: {},
			type: 'example',
		};
		const repository = {
			checkpoint: vi.fn(),
			claimNext: vi.fn().mockResolvedValue(job),
		};
		const notifications = { update: vi.fn() };
		const registry = {
			get: () => ({
				process: vi.fn().mockResolvedValue({
					done: false,
					notification: { message: '5 of 10', title: 'Working' },
					progressCurrent: 5,
					progressTotal: 10,
					state: { cursor: 5 },
				}),
			}),
		};

		const worker = createJobWorker({ notifications, registry, repository, workerId: 'worker-1' });
		await expect(worker.processNext()).resolves.toBe(true);
		expect(repository.checkpoint).toHaveBeenCalledWith(
			job,
			'worker-1',
			expect.objectContaining({ progressCurrent: 5, state: { cursor: 5 } }),
		);
		expect(notifications.update).toHaveBeenCalledWith(8, expect.objectContaining({ title: 'Working' }));
	});

	it('marks a completed job and reuses the same notification', async () => {
		const job = {
			attempts: 0,
			id: 13,
			maxAttempts: 5,
			notificationId: 9,
			payload: {},
			progressCurrent: 5,
			progressTotal: 10,
			state: {},
			type: 'example',
		};
		const repository = {
			claimNext: vi.fn().mockResolvedValue(job),
			complete: vi.fn(),
		};
		const notifications = { update: vi.fn() };
		const result = {
			done: true,
			notification: { reopen: true, severity: 'success', title: 'Done' },
			progressCurrent: 10,
			progressTotal: 10,
			state: { cursor: 10 },
			status: 'completed',
		};
		const registry = { get: () => ({ process: vi.fn().mockResolvedValue(result) }) };

		const worker = createJobWorker({ notifications, registry, repository, workerId: 'worker-1' });
		await worker.processNext();
		expect(repository.complete).toHaveBeenCalledWith(job, 'worker-1', result);
		expect(notifications.update).toHaveBeenCalledWith(9, expect.objectContaining({ reopen: true, title: 'Done' }));
	});
});
__OMDN_PLATFORM_FILE__

cat > server/modules/jobs/handlers/mediaVariantSyncJob.test.js <<'__OMDN_PLATFORM_FILE__'
import { describe, expect, it, vi } from 'vitest';
import createMediaVariantSyncJob from './mediaVariantSyncJob';

describe('media variant sync job', () => {
	it('persists progress between batches', async () => {
		const mediaService = {
			syncVariantBatch: vi.fn().mockResolvedValue({
				assetsProcessed: 20,
				done: false,
				failedAssetIds: [],
				failedCount: 0,
				generatedVariants: 40,
				lastAssetId: 25,
				removedVariants: 0,
			}),
		};
		const result = await createMediaVariantSyncJob(mediaService).process({
			id: 5,
			payload: { generate: [{ name: 'medium' }], maxAssetId: 90, remove: [], totalAssets: 60 },
			progressTotal: 60,
			state: { lastAssetId: 5, processed: 10 },
		});

		expect(result.done).toBe(false);
		expect(result.progressCurrent).toBe(30);
		expect(result.state.lastAssetId).toBe(25);
		expect(result.state.generatedVariants).toBe(40);
		expect(result.notification.metadata).toMatchObject({ processed: 30, status: 'processing', total: 60 });
	});

	it('finishes with a warning when individual images failed', async () => {
		const mediaService = {
			syncVariantBatch: vi.fn().mockResolvedValue({
				assetsProcessed: 2,
				done: true,
				failedAssetIds: [21],
				failedCount: 1,
				generatedVariants: 1,
				lastAssetId: 21,
				removedVariants: 0,
			}),
		};
		const result = await createMediaVariantSyncJob(mediaService).process({
			id: 6,
			payload: { generate: [], maxAssetId: 21, remove: [], totalAssets: 2 },
			progressTotal: 2,
			state: {},
		});
		expect(result.done).toBe(true);
		expect(result.status).toBe('completed_with_errors');
		expect(result.notification).toMatchObject({ reopen: true, severity: 'warning' });
	});
});
__OMDN_PLATFORM_FILE__

cat > server/modules/notifications/notificationService.test.js <<'__OMDN_PLATFORM_FILE__'
import { describe, expect, it, vi } from 'vitest';
import createNotificationService from './notificationService';

describe('notification service', () => {
	it('supports public notifications without a user', async () => {
		const repository = { create: vi.fn(async (value) => ({ id: 1, ...value })) };
		const notification = await createNotificationService(repository).create({
			audience: 'public',
			message: 'Maintenance tonight',
			title: 'Maintenance',
		});
		expect(notification).toMatchObject({ audience: 'public', id: 1 });
	});

	it('requires a target for user notifications', async () => {
		const service = createNotificationService({ create: vi.fn() });
		await expect(service.create({ audience: 'user', message: 'Done', title: 'Job' })).rejects.toThrow('require a user');
	});

	it('can reopen an updated notification', async () => {
		const repository = {
			resetState: vi.fn(),
			update: vi.fn().mockResolvedValue(1),
		};
		const service = createNotificationService(repository);
		await service.update(7, { reopen: true, severity: 'success', title: 'Complete' });
		expect(repository.update).toHaveBeenCalledWith(7, { severity: 'success', title: 'Complete' });
		expect(repository.resetState).toHaveBeenCalledWith(7);
	});
});
__OMDN_PLATFORM_FILE__

cat > server/modules/media/mediaService.test.js <<'__OMDN_PLATFORM_FILE__'
import sharp from 'sharp';
import { describe, expect, it, vi } from 'vitest';
import createMediaService from './mediaService';

const settings = {
	acceptedMimeTypes: ['image/jpeg', 'image/png'],
	imageSizes: [
		{ fit: 'cover', height: 64, name: 'thumbnail', width: 64 },
		{ fit: 'inside', height: 800, name: 'large', width: 800 },
	],
	maxSourceHeight: 1000,
	maxSourcePixels: 1_000_000,
	maxSourceWidth: 1000,
	maxUploadBytes: 1_000_000,
};

describe('media service', () => {
	it('decodes, re-encodes, writes variants, and stores a sanitized filename', async () => {
		const buffer = await sharp({ create: { background: '#ff0000', channels: 4, height: 100, width: 200 } })
			.png()
			.toBuffer();
		const repository = {
			create: vi.fn(async (asset) => ({ id: 3, ...asset })),
			getSettings: vi.fn().mockResolvedValue(settings),
		};
		const storage = { deletePrefix: vi.fn(), write: vi.fn() };
		const asset = await createMediaService(repository, storage).upload(
			{ buffer, originalname: 'Olá User (Final)!!.png', size: buffer.length },
			7,
			'A red image',
		);
		expect(asset).toMatchObject({
			extension: 'png',
			height: 100,
			id: 3,
			mimeType: 'image/png',
			originalFilename: 'ola-user-final.png',
			width: 200,
		});
		expect(asset.storageKey).not.toContain('user');
		expect(asset.storageKey).toMatch(/^\d{4}\/\d{2}\/[0-9a-f-]+\/original\.png$/u);
		expect(asset.variants).toHaveLength(2);
		expect(storage.write).toHaveBeenCalledTimes(3);
	});

	it('rejects decoded formats that administrators have disabled', async () => {
		const buffer = await sharp({ create: { background: '#fff', channels: 3, height: 10, width: 10 } })
			.jpeg()
			.toBuffer();
		const repository = { create: vi.fn(), getSettings: vi.fn().mockResolvedValue({ ...settings, acceptedMimeTypes: ['image/png'] }) };
		await expect(
			createMediaService(repository, { deletePrefix: vi.fn(), write: vi.fn() }).upload(
				{ buffer, originalname: 'fake.png', size: buffer.length },
				7,
			),
		).rejects.toThrow('That image format is not accepted');
		expect(repository.create).not.toHaveBeenCalled();
	});

	it('rejects files that cannot be decoded as JPEG or PNG', async () => {
		const repository = { create: vi.fn(), getSettings: vi.fn().mockResolvedValue(settings) };
		await expect(
			createMediaService(repository, { deletePrefix: vi.fn(), write: vi.fn() }).upload(
				{ buffer: Buffer.from('<svg></svg>'), originalname: 'unsafe.jpg', size: 11 },
				7,
			),
		).rejects.toThrow('not a valid JPEG or PNG');
	});

	it('sanitizes edited filenames and preserves the real stored extension', async () => {
		const repository = {
			findMetadata: vi.fn().mockResolvedValue({ extension: 'jpg', id: 4 }),
			updateMetadata: vi.fn().mockResolvedValue(1),
		};
		const service = createMediaService(repository, { deletePrefix: vi.fn() });
		const result = await service.updateMetadata(4, {
			caption: '',
			defaultAltText: 'Alt',
			description: '',
			filename: 'São João FINAL!!.png',
			title: 'Title',
		});
		expect(repository.updateMetadata).toHaveBeenCalledWith(
			4,
			expect.objectContaining({ filename: 'sao-joao-final.jpg' }),
		);
		expect(result.original_filename).toBe('sao-joao-final.jpg');
	});

	it('replaces an edited image and regenerates configured variants without changing the media identity', async () => {
		const buffer = await sharp({ create: { background: '#00ff00', channels: 4, height: 150, width: 90 } })
			.png()
			.toBuffer();
		const repository = {
			findForImageEdit: vi.fn().mockResolvedValue({
				extension: 'png',
				id: 9,
				mime_type: 'image/png',
				storage_key: 'ab/existing-uuid/original.png',
				uuid: 'existing-uuid',
			}),
			getSettings: vi.fn().mockResolvedValue(settings),
			replaceImage: vi.fn().mockResolvedValue(1),
		};
		const storage = { replace: vi.fn() };

		const result = await createMediaService(repository, storage).replaceImage(9, {
			buffer,
			originalname: 'edited.png',
			size: buffer.length,
		});

		expect(result).toMatchObject({ id: 9, height: 150, width: 90 });
		expect(storage.replace).toHaveBeenCalledTimes(3);
		expect(repository.replaceImage).toHaveBeenCalledWith(
			9,
			expect.objectContaining({
				height: 150,
				variants: expect.any(Array),
				width: 90,
			}),
		);
	});

	it('bulk deletion removes unused images but keeps referenced images', async () => {
		const repository = {
			deleteMany: vi.fn().mockResolvedValue(1),
			findForDeletion: vi.fn().mockResolvedValue([
				{ id: 1, referenceCount: 0, storageKey: '2026/08/uuid-one/original.jpg' },
				{ id: 2, referenceCount: 3, storageKey: 'bb/uuid-two/original.jpg' },
			]),
		};
		const storage = { deletePrefix: vi.fn().mockResolvedValue() };
		const result = await createMediaService(repository, storage).deleteMany([1, 2]);
		expect(repository.deleteMany).toHaveBeenCalledWith([1]);
		expect(storage.deletePrefix).toHaveBeenCalledWith('2026/08/uuid-one');
		expect(result.deletedIds).toEqual([1]);
		expect(result.blocked).toEqual([{ id: 2, referenceCount: 3 }]);
	});
	it('saves changed media settings without regenerating images inside the request', async () => {
		const nextSettings = {
			...settings,
			imageSizes: [...settings.imageSizes, { fit: 'inside', height: 1200, name: 'hero', width: 1200 }],
		};
		const repository = {
			getSettings: vi.fn().mockResolvedValue(settings),
			getVariantSyncSnapshot: vi.fn().mockResolvedValue({ maxAssetId: 50, totalAssets: 42 }),
			updateSettings: vi.fn(),
		};
		const storage = { read: vi.fn(), replace: vi.fn() };
		const result = await createMediaService(repository, storage).updateSettings(nextSettings, 7);

		expect(repository.updateSettings).toHaveBeenCalledWith(nextSettings, 7);
		expect(storage.read).not.toHaveBeenCalled();
		expect(storage.replace).not.toHaveBeenCalled();
		expect(result.sync).toMatchObject({ maxAssetId: 50, totalAssets: 42 });
		expect(result.sync.generate).toEqual([expect.objectContaining({ name: 'hero' })]);
	});

	it('synchronizes media variants in resumable batches', async () => {
		const original = await sharp({ create: { background: '#00f', channels: 3, height: 100, width: 100 } })
			.jpeg()
			.toBuffer();
		const repository = {
			deleteVariantNames: vi.fn().mockResolvedValue(1),
			listReadyAssetsForVariantSync: vi.fn().mockResolvedValue([
				{ extension: 'jpg', id: 11, mimeType: 'image/jpeg', storageKey: '2026/08/uuid/original.jpg' },
			]),
			upsertVariant: vi.fn(),
		};
		const storage = {
			delete: vi.fn(),
			read: vi.fn().mockResolvedValue(original),
			replace: vi.fn(),
		};
		const result = await createMediaService(repository, storage).syncVariantBatch({
			batchSize: 20,
			generate: [{ fit: 'inside', height: 50, name: 'small', width: 50 }],
			lastAssetId: 5,
			maxAssetId: 11,
			remove: ['legacy'],
		});

		expect(repository.listReadyAssetsForVariantSync).toHaveBeenCalledWith({ afterId: 5, limit: 20, throughId: 11 });
		expect(repository.upsertVariant).toHaveBeenCalledOnce();
		expect(storage.delete).toHaveBeenCalledWith('2026/08/uuid/legacy.jpg');
		expect(result).toMatchObject({ assetsProcessed: 1, done: true, lastAssetId: 11 });
	});

});
__OMDN_PLATFORM_FILE__

node <<'EOF'
import fs from 'node:fs';

const file = 'server/expressApp.js';
let source = fs.readFileSync(file, 'utf8');

if (!source.includes("#server/modules/notifications/notificationModule")) {
	const marker = "import createApiRoutes from '#server/routes/apiRoutes';";
	if (!source.includes(marker)) throw new Error('Unable to locate API route import in server/expressApp.js');
	source = source.replace(
		marker,
		"import createNotificationModule from '#server/modules/notifications/notificationModule';\n\n" + marker,
	);
}

const csrfMarker = "app.use('/api', requireCsrfProtection);";
const notificationMount = "app.use('/api/notifications', createNotificationModule(services.notifications));";
if (!source.includes(notificationMount)) {
	if (!source.includes(csrfMarker)) throw new Error('Unable to locate API CSRF middleware in server/expressApp.js');
	source = source.replace(csrfMarker, `${csrfMarker}\n\n\t${notificationMount}`);
}

const oldAdminMount = "createAdminModule(db, config)";
const newAdminMount = "createAdminModule(db, config, { jobs: services.jobs })";
if (source.includes(oldAdminMount)) {
	source = source.replace(oldAdminMount, newAdminMount);
} else if (!source.includes(newAdminMount)) {
	throw new Error('Unable to locate admin module mount in server/expressApp.js');
}

fs.writeFileSync(file, source);
EOF

node <<'EOF'
import fs from 'node:fs';

const file = 'src/pages/AdminMediaSettingsPage.jsx';
let source = fs.readFileSync(file, 'utf8');
const oldText = 'Changes apply to new uploads. Existing immutable variants are not rewritten automatically.';
const newText = 'Changes are saved immediately. Existing images are synchronized in the background and you can leave this page while regeneration runs.';
if (source.includes(oldText)) source = source.replace(oldText, newText);
fs.writeFileSync(file, source);
EOF

echo 'Platform jobs, notifications, and background media regeneration applied.'

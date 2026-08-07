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

-- migrate:up
ALTER TABLE users
	ADD COLUMN backoffice_locale VARCHAR(5)
		CHARACTER SET ascii
		COLLATE ascii_bin
		NOT NULL
		DEFAULT 'en'
		AFTER display_name,
	ADD CONSTRAINT chk_users_backoffice_locale
		CHECK (backoffice_locale IN ('en', 'pt'));

UPDATE users
SET backoffice_locale = COALESCE(
	(
		SELECT platform_settings.backoffice_locale
		FROM platform_settings
		WHERE platform_settings.id = 1
	),
	'en'
);

DROP TABLE platform_settings;

-- migrate:down
CREATE TABLE platform_settings (
	id TINYINT UNSIGNED NOT NULL,
	backoffice_locale VARCHAR(5)
		CHARACTER SET ascii
		COLLATE ascii_bin
		NOT NULL
		DEFAULT 'en',
	updated_by_user_id BIGINT UNSIGNED NULL,
	updated_at DATETIME(3) NOT NULL
		DEFAULT CURRENT_TIMESTAMP(3)
		ON UPDATE CURRENT_TIMESTAMP(3),
	PRIMARY KEY (id),
	CONSTRAINT chk_platform_settings_singleton
		CHECK (id = 1),
	CONSTRAINT chk_platform_settings_backoffice_locale
		CHECK (backoffice_locale IN ('en', 'pt')),
	CONSTRAINT fk_platform_settings_user
		FOREIGN KEY (updated_by_user_id)
		REFERENCES users (id)
		ON DELETE SET NULL
) ENGINE=InnoDB
	DEFAULT CHARSET=utf8mb4
	COLLATE=utf8mb4_unicode_ci;

INSERT INTO platform_settings (
	id,
	backoffice_locale
)
SELECT
	1,
	COALESCE(
		(
			SELECT users.backoffice_locale
			FROM users
			ORDER BY users.id
			LIMIT 1
		),
		'en'
	);

ALTER TABLE users
	DROP CONSTRAINT chk_users_backoffice_locale,
	DROP COLUMN backoffice_locale;

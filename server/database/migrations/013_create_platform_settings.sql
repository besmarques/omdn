-- migrate:up
CREATE TABLE platform_settings (
	id TINYINT UNSIGNED NOT NULL,
	backoffice_locale VARCHAR(5) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'en',
	updated_by_user_id BIGINT UNSIGNED NULL,
	updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
	PRIMARY KEY (id),
	CONSTRAINT chk_platform_settings_singleton CHECK (id = 1),
	CONSTRAINT chk_platform_settings_backoffice_locale CHECK (
		backoffice_locale IN ('en', 'pt')
	),
	CONSTRAINT fk_platform_settings_user
		FOREIGN KEY (updated_by_user_id)
		REFERENCES users (id)
		ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO platform_settings (
	id,
	backoffice_locale
)
VALUES (
	1,
	'en'
);

-- migrate:down
DROP TABLE platform_settings;

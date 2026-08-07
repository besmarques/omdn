-- migrate:up transaction:false

CREATE TABLE content_languages (
	locale VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	label VARCHAR(100) NOT NULL,
	native_name VARCHAR(100) NOT NULL,
	is_active TINYINT(1) NOT NULL DEFAULT 0,
	is_default TINYINT(1) NOT NULL DEFAULT 0,
	default_slot TINYINT UNSIGNED
		GENERATED ALWAYS AS (CASE WHEN is_default = 1 THEN 1 ELSE NULL END) STORED,
	sort_order INT UNSIGNED NOT NULL DEFAULT 0,
	updated_by_user_id BIGINT UNSIGNED NULL,
	created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
		ON UPDATE CURRENT_TIMESTAMP(3),

	PRIMARY KEY (locale),
	UNIQUE KEY uq_content_languages_default (default_slot),
	KEY idx_content_languages_active (is_active, sort_order, locale),
	CONSTRAINT chk_content_languages_active CHECK (is_active IN (0, 1)),
	CONSTRAINT chk_content_languages_default CHECK (is_default IN (0, 1)),
	CONSTRAINT chk_content_languages_default_active CHECK (is_default = 0 OR is_active = 1),
	CONSTRAINT fk_content_languages_updated_by
		FOREIGN KEY (updated_by_user_id)
		REFERENCES users (id)
		ON DELETE SET NULL
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

INSERT INTO content_languages (
	locale,
	label,
	native_name,
	is_active,
	is_default,
	sort_order
)
VALUES
	('pt', 'Portuguese', 'Português', 1, 1, 0),
	('en', 'English', 'English', 0, 0, 1),
	('fr', 'French', 'Français', 0, 0, 2);

CREATE TABLE content_translation_groups (
	id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
	created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	PRIMARY KEY (id)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

INSERT INTO content_translation_groups (id, created_at)
SELECT id, created_at
FROM posts;

ALTER TABLE posts
	ADD COLUMN locale VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'pt' AFTER content_type,
	ADD COLUMN translation_group_id BIGINT UNSIGNED NULL AFTER locale;

UPDATE posts
SET translation_group_id = id;

ALTER TABLE posts
	MODIFY translation_group_id BIGINT UNSIGNED NOT NULL,
	ADD UNIQUE KEY uq_posts_translation_locale (translation_group_id, locale),
	ADD KEY idx_posts_locale_type_status_published (locale, content_type, status, published_at DESC, id DESC),
	ADD CONSTRAINT fk_posts_locale
		FOREIGN KEY (locale)
		REFERENCES content_languages (locale)
		ON UPDATE RESTRICT
		ON DELETE RESTRICT,
	ADD CONSTRAINT fk_posts_translation_group
		FOREIGN KEY (translation_group_id)
		REFERENCES content_translation_groups (id)
		ON DELETE RESTRICT;

ALTER TABLE route_slugs
	ADD COLUMN locale VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'pt' AFTER resource_id;

UPDATE route_slugs AS route_slug
INNER JOIN posts
	ON route_slug.resource_type = 'post'
	AND route_slug.resource_id = posts.id
SET route_slug.locale = posts.locale;

ALTER TABLE route_slugs
	DROP INDEX uq_route_slugs_slug,
	ADD UNIQUE KEY uq_route_slugs_locale_slug (locale, slug),
	ADD KEY idx_route_slugs_locale_resource (locale, resource_type, resource_id, kind),
	ADD CONSTRAINT fk_route_slugs_locale
		FOREIGN KEY (locale)
		REFERENCES content_languages (locale)
		ON UPDATE RESTRICT
		ON DELETE RESTRICT;

-- migrate:down transaction:false

ALTER TABLE route_slugs
	DROP FOREIGN KEY fk_route_slugs_locale,
	DROP INDEX idx_route_slugs_locale_resource,
	DROP INDEX uq_route_slugs_locale_slug,
	ADD UNIQUE KEY uq_route_slugs_slug (slug),
	DROP COLUMN locale;

ALTER TABLE posts
	DROP FOREIGN KEY fk_posts_translation_group,
	DROP FOREIGN KEY fk_posts_locale,
	DROP INDEX idx_posts_locale_type_status_published,
	DROP INDEX uq_posts_translation_locale,
	DROP COLUMN translation_group_id,
	DROP COLUMN locale;

DROP TABLE content_translation_groups;
DROP TABLE content_languages;

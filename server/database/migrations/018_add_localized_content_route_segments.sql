-- migrate:up transaction:false

CREATE TABLE content_language_routes (
	locale VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	content_type VARCHAR(32) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
	path_segment VARCHAR(120) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
	created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
		ON UPDATE CURRENT_TIMESTAMP(3),

	PRIMARY KEY (locale, content_type),
	UNIQUE KEY uq_content_language_routes_path (locale, path_segment),
	KEY idx_content_language_routes_type (content_type, locale),
	CONSTRAINT fk_content_language_routes_locale
		FOREIGN KEY (locale)
		REFERENCES content_languages (locale)
		ON UPDATE RESTRICT
		ON DELETE CASCADE,
	CONSTRAINT fk_content_language_routes_content_type
		FOREIGN KEY (content_type)
		REFERENCES content_types (slug)
		ON UPDATE RESTRICT
		ON DELETE CASCADE
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

INSERT INTO content_language_routes (locale, content_type, path_segment)
VALUES
	('pt', 'article', 'artigos'),
	('pt', 'recipe', 'receitas'),
	('en', 'article', 'articles'),
	('en', 'recipe', 'recipes'),
	('fr', 'article', 'articles'),
	('fr', 'recipe', 'recettes');

-- migrate:down transaction:false

DROP TABLE content_language_routes;

-- migrate:up
ALTER TABLE media_assets
	ADD COLUMN title VARCHAR(255) NULL AFTER default_alt_text,
	ADD COLUMN caption TEXT NULL AFTER title,
	ADD COLUMN description TEXT NULL AFTER caption;

-- migrate:down
ALTER TABLE media_assets
	DROP COLUMN description,
	DROP COLUMN caption,
	DROP COLUMN title;


import { insertRevisionMedia } from './postMediaRepository.js';

async function availableSlug(connection, locale, requestedSlug) {
	for (let suffix = 1; suffix <= 1000; suffix += 1) {
		const marker = suffix === 1 ? '' : `-${suffix}`;
		const candidate = `${requestedSlug.slice(0, 200 - marker.length)}${marker}`;
		const [[existing]] = await connection.execute(
			`SELECT id FROM route_slugs WHERE locale = ? AND slug = ? LIMIT 1`,
			[locale, candidate],
		);
		if (!existing) return candidate;
	}

	throw new Error('Unable to reserve a translation slug');
}

export default function createEditPostRepository(db) {
	async function findById(contentType, id, { includeTrashed = false } = {}) {
		const [[post]] = await db.execute(
			`SELECT posts.id, posts.owner_user_id, posts.status, posts.lock_version, posts.is_pillar_content,
			        posts.locale, posts.translation_group_id,
			        route_slugs.slug, post_revisions.title, post_revisions.excerpt,
			        post_revisions.seo_title, post_revisions.seo_description,
			        post_revisions.focus_keyword, post_revisions.source,
			        posts.primary_category_id
			 FROM posts
			 INNER JOIN post_revision_heads ON post_revision_heads.post_id = posts.id
			 INNER JOIN post_revisions ON post_revisions.id = post_revision_heads.current_revision_id
			 INNER JOIN route_slugs ON route_slugs.resource_type = 'post' AND route_slugs.resource_id = posts.id AND route_slugs.locale = posts.locale AND route_slugs.kind = 'canonical'
			 WHERE posts.id = ? AND posts.content_type = ? ${includeTrashed ? '' : 'AND posts.trashed_at IS NULL'}`,
			[id, contentType],
		);
		if (!post) return null;
		const [[tags], [media], [translations]] = await Promise.all([
			db.execute(`SELECT tag_id FROM post_tags WHERE post_id = ? ORDER BY tag_id`, [id]),
			db.execute(
				`SELECT post_revision_media.media_asset_id AS id, post_revision_media.role, post_revision_media.alt_text,
				        post_revision_media.sort_position
				 FROM post_revision_media
				 WHERE post_revision_media.revision_id = (SELECT current_revision_id FROM post_revision_heads WHERE post_id = ?)
				 ORDER BY post_revision_media.role, post_revision_media.sort_position`,
				[id],
			),
			db.execute(
				`SELECT translated.id, translated.locale, translated.status, translated.trashed_at, translated.updated_at,
				        revision.title, canonical.slug
				 FROM posts AS translated
				 INNER JOIN post_revision_heads AS heads ON heads.post_id = translated.id
				 INNER JOIN post_revisions AS revision ON revision.id = heads.current_revision_id
				 INNER JOIN route_slugs AS canonical
					ON canonical.resource_type = 'post'
					AND canonical.resource_id = translated.id
					AND canonical.locale = translated.locale
					AND canonical.kind = 'canonical'
				 WHERE translated.translation_group_id = ?
				   AND translated.content_type = ?
				 ORDER BY translated.locale`,
				[post.translation_group_id, contentType],
			),
		]);
		return {
			...post,
			id: Number(post.id),
			lock_version: Number(post.lock_version),
			is_pillar_content: Boolean(post.is_pillar_content),
			owner_user_id: Number(post.owner_user_id),
			primary_category_id: post.primary_category_id ? Number(post.primary_category_id) : null,
			translation_group_id: Number(post.translation_group_id),
			source: typeof post.source === 'string' ? JSON.parse(post.source) : post.source,
			tag_ids: tags.map(({ tag_id: tagId }) => Number(tagId)),
			translations: translations.map((translation) => ({
				id: Number(translation.id),
				locale: translation.locale,
				slug: translation.slug,
				status: translation.status,
				title: translation.title,
				trashed: Boolean(translation.trashed_at),
				updatedAt: translation.updated_at,
			})),
			media: {
				featured: media.find(({ role }) => role === 'featured')
					? {
							altText: media.find(({ role }) => role === 'featured').alt_text,
							id: Number(media.find(({ role }) => role === 'featured').id),
						}
					: null,
				gallery: media.filter(({ role }) => role === 'gallery').map((usage) => ({ altText: usage.alt_text, id: Number(usage.id) })),
			},
		};
	}

	async function createTranslation({ actor, contentType, sourcePostId, targetLocale }) {
		const connection = await db.getConnection();
		try {
			await connection.beginTransaction();
			const [[source]] = await connection.execute(
				`SELECT posts.id, posts.translation_group_id, posts.visibility, posts.is_pillar_content,
				        heads.current_revision_id, revision.title, revision.excerpt,
				        revision.seo_title, revision.seo_description, revision.focus_keyword,
				        revision.layout_key, revision.template_key, revision.header_key, revision.footer_key,
				        revision.region_config, revision.source, revision.source_schema_version,
				        revision.render_version, revision.plain_text, revision.source_sha256,
				        canonical.slug
				 FROM posts
				 INNER JOIN post_revision_heads AS heads ON heads.post_id = posts.id
				 INNER JOIN post_revisions AS revision ON revision.id = heads.current_revision_id
				 INNER JOIN route_slugs AS canonical
					ON canonical.resource_type = 'post'
					AND canonical.resource_id = posts.id
					AND canonical.kind = 'canonical'
				 WHERE posts.id = ? AND posts.content_type = ? AND posts.trashed_at IS NULL
				 FOR UPDATE`,
				[sourcePostId, contentType],
			);
			if (!source) throw Object.assign(new Error('Post not found'), { code: 'POST_NOT_FOUND' });

			const [[existingTranslation]] = await connection.execute(
				`SELECT id FROM posts WHERE translation_group_id = ? AND locale = ? LIMIT 1`,
				[source.translation_group_id, targetLocale],
			);
			if (existingTranslation) {
				throw Object.assign(new Error('A translation already exists for that language'), { code: 'TRANSLATION_EXISTS' });
			}

			const [authorResult] = await connection.execute(
				`INSERT INTO authors (user_id, display_name)
				 VALUES (?, ?)
				 ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`,
				[actor.id, actor.displayName],
			);
			const slug = await availableSlug(connection, targetLocale, source.slug);
			const [postResult] = await connection.execute(
				`INSERT INTO posts (
					owner_user_id, author_id, content_type, locale, translation_group_id,
					status, visibility, is_pillar_content
				 ) VALUES (?, ?, ?, ?, ?, 'draft', ?, ?)`,
				[
					actor.id,
					authorResult.insertId,
					contentType,
					targetLocale,
					source.translation_group_id,
					source.visibility,
					source.is_pillar_content,
				],
			);
			const [revisionResult] = await connection.execute(
				`INSERT INTO post_revisions (
					post_id, revision_number, created_by_user_id, title, excerpt,
					seo_title, seo_description, focus_keyword, layout_key, template_key,
					header_key, footer_key, region_config, source, source_schema_version,
					render_version, plain_text, source_sha256
				 ) VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
				[
					postResult.insertId,
					actor.id,
					source.title,
					source.excerpt,
					source.seo_title,
					source.seo_description,
					source.focus_keyword,
					source.layout_key,
					source.template_key,
					source.header_key,
					source.footer_key,
					typeof source.region_config === 'string' ? source.region_config : JSON.stringify(source.region_config),
					typeof source.source === 'string' ? source.source : JSON.stringify(source.source),
					source.source_schema_version,
					source.render_version,
					source.plain_text,
					source.source_sha256,
				],
			);
			await connection.execute(
				`INSERT INTO post_revision_media (revision_id, media_asset_id, role, sort_position, alt_text)
				 SELECT ?, media_asset_id, role, sort_position, alt_text
				 FROM post_revision_media
				 WHERE revision_id = ?`,
				[revisionResult.insertId, source.current_revision_id],
			);
			await connection.execute(
				`INSERT INTO post_revision_heads (post_id, current_revision_id) VALUES (?, ?)`,
				[postResult.insertId, revisionResult.insertId],
			);
			await connection.execute(
				`INSERT INTO route_slugs (resource_type, resource_id, locale, slug, kind)
				 VALUES ('post', ?, ?, ?, 'canonical')`,
				[postResult.insertId, targetLocale, slug],
			);

			const payload = JSON.stringify({
				contentType,
				locale: targetLocale,
				postId: Number(postResult.insertId),
				sourcePostId: Number(sourcePostId),
				translationGroupId: Number(source.translation_group_id),
			});
			const [outbox] = await connection.execute(
				`INSERT INTO domain_outbox (aggregate_type, aggregate_id, event_type, payload)
				 VALUES ('post', ?, 'post_translation_created', ?)`,
				[postResult.insertId, payload],
			);
			await connection.execute(
				`INSERT INTO content_events (outbox_id, post_id, revision_id, actor_user_id, event_type, metadata)
				 VALUES (?, ?, ?, ?, 'post_translation_created', ?)`,
				[outbox.insertId, postResult.insertId, revisionResult.insertId, actor.id, payload],
			);

			await connection.commit();
			return {
				id: Number(postResult.insertId),
				locale: targetLocale,
				slug,
				status: 'draft',
			};
		} catch (error) {
			await connection.rollback();
			throw error;
		} finally {
			connection.release();
		}
	}

	async function update(record) {
		const connection = await db.getConnection();
		try {
			await connection.beginTransaction();
			const [[post]] = await connection.execute(
				`SELECT posts.lock_version, posts.status, posts.locale, post_revision_heads.current_revision_id,
				        post_revision_heads.published_revision_id, post_revisions.revision_number,
				        post_revisions.layout_key, post_revisions.template_key, post_revisions.header_key,
				        post_revisions.footer_key, post_revisions.region_config, post_revisions.render_version
				 FROM posts
				 INNER JOIN post_revision_heads ON post_revision_heads.post_id = posts.id
				 INNER JOIN post_revisions ON post_revisions.id = post_revision_heads.current_revision_id
				 WHERE posts.id = ? AND posts.content_type = ? FOR UPDATE`,
				[record.id, record.contentType],
			);
			if (!post) throw Object.assign(new Error('Post not found'), { code: 'POST_NOT_FOUND' });
			if (Number(post.lock_version) !== record.expectedLockVersion)
				throw Object.assign(new Error('This post was changed by another editor. Reload before saving.'), { code: 'EDIT_CONFLICT' });

			if (record.categoryId) {
				const [[category]] = await connection.execute(`SELECT id FROM categories WHERE id = ? AND content_type = ?`, [
					record.categoryId,
					record.contentType,
				]);
				if (!category) throw new RangeError('The selected category belongs to another content type');
			}
			if (record.tagIds.length > 0) {
				const placeholders = record.tagIds.map(() => '?').join(', ');
				const [tags] = await connection.execute(`SELECT id FROM tags WHERE content_type = ? AND id IN (${placeholders})`, [
					record.contentType,
					...record.tagIds,
				]);
				if (tags.length !== new Set(record.tagIds).size) throw new RangeError('One or more selected tags belong to another content type');
			}

			const [revision] = await connection.execute(
				`INSERT INTO post_revisions (
					post_id, revision_number, created_by_user_id, title, excerpt, seo_title,
					seo_description, focus_keyword, layout_key, template_key, header_key,
					footer_key, region_config, source, source_schema_version, render_version,
					plain_text, source_sha256
				 ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
				[
					record.id,
					Number(post.revision_number) + 1,
					record.actor.id,
					record.source.title,
					record.excerpt,
					record.seo.title,
					record.seo.description,
					record.seo.focusKeyword,
					post.layout_key,
					post.template_key,
					post.header_key,
					post.footer_key,
					post.region_config,
					JSON.stringify(record.source),
					post.render_version,
					record.plainText,
					record.sourceHash,
				],
			);
			await insertRevisionMedia(connection, revision.insertId, record.media);
			await connection.execute(
				`UPDATE post_revision_heads
				 SET current_revision_id = ?
				 WHERE post_id = ?`,
				[revision.insertId, record.id],
			);
			await connection.execute(
				`UPDATE posts SET primary_category_id = ?, is_pillar_content = ?, lock_version = lock_version + 1 WHERE id = ?`,
				[record.categoryId || null, record.isPillar, record.id],
			);
			await connection.execute(`DELETE FROM post_categories WHERE post_id = ?`, [record.id]);
			if (record.categoryId)
				await connection.execute(`INSERT INTO post_categories (post_id, category_id) VALUES (?, ?)`, [record.id, record.categoryId]);
			await connection.execute(`DELETE FROM post_tags WHERE post_id = ?`, [record.id]);
			for (const tagId of new Set(record.tagIds))
				await connection.execute(`INSERT INTO post_tags (post_id, tag_id) VALUES (?, ?)`, [record.id, tagId]);

			const [[canonical]] = await connection.execute(
				`SELECT id, slug FROM route_slugs WHERE resource_type = 'post' AND resource_id = ? AND kind = 'canonical' FOR UPDATE`,
				[record.id],
			);
			if (canonical.slug !== record.slug) {
				await connection.execute(`UPDATE route_slugs SET kind = 'redirect' WHERE id = ?`, [canonical.id]);
				await connection.execute(
					`INSERT INTO route_slugs (resource_type, resource_id, locale, slug, kind) VALUES ('post', ?, ?, ?, 'canonical')`,
					[record.id, post.locale, record.slug],
				);
			}

			const eventType = 'post_revision_created';
			const eventPayload = JSON.stringify({
				actorUserId: Number(record.actor.id),
				contentType: record.contentType,
				postId: Number(record.id),
				previousRevisionId: Number(post.current_revision_id),
				revisionId: Number(revision.insertId),
			});
			const [outbox] = await connection.execute(
				`INSERT INTO domain_outbox (aggregate_type, aggregate_id, event_type, payload)
				 VALUES ('post', ?, ?, ?)`,
				[record.id, eventType, eventPayload],
			);
			await connection.execute(
				`INSERT INTO content_events (outbox_id, post_id, revision_id, actor_user_id, event_type, metadata)
				 VALUES (?, ?, ?, ?, ?, ?)`,
				[outbox.insertId, record.id, revision.insertId, record.actor.id, eventType, eventPayload],
			);

			await connection.commit();
			return { id: record.id, lockVersion: record.expectedLockVersion + 1, slug: record.slug };
		} catch (error) {
			await connection.rollback();
			throw error;
		} finally {
			connection.release();
		}
	}

	return { createTranslation, findById, update };
}

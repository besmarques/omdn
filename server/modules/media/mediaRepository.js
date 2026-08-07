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

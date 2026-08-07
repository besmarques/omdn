#!/usr/bin/env bash
set -euo pipefail

if [ ! -f package.json ]; then
  echo "Run this script from the OMDN repository root."
  exit 1
fi

cat > server/modules/media/mediaService.js <<'__OMDN_FILE__'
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
	if (asset.mimeType === 'image/jpeg' && asset.extension === 'jpg') {
		return formats.jpeg;
	}

	if (asset.mimeType === 'image/png' && asset.extension === 'png') {
		return formats.png;
	}

	throw new RangeError(`Unsupported stored image format for media asset ${asset.id}`);
}

function sameImageSize(left, right) {
	return (
		left?.fit === right?.fit &&
		left?.height === right?.height &&
		left?.width === right?.width
	);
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
	if (!file) {
		throw new RangeError('Choose an image to upload');
	}

	if (file.size > settings.maxUploadBytes) {
		throw new RangeError('The image exceeds the configured upload limit');
	}

	let metadata;
	try {
		metadata = await sharp(file.buffer, {
			limitInputPixels: settings.maxSourcePixels,
		}).metadata();
	} catch {
		throw new RangeError('The uploaded file is not a valid JPEG or PNG image');
	}

	const format = formats[metadata.format];
	if (!format || !settings.acceptedMimeTypes.includes(format.mimeType)) {
		throw new RangeError('That image format is not accepted');
	}

	if (
		!metadata.width ||
		!metadata.height ||
		metadata.width > settings.maxSourceWidth ||
		metadata.height > settings.maxSourceHeight
	) {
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
			.resize({
				fit: size.fit,
				height: size.height,
				withoutEnlargement: true,
				width: size.width,
			}),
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
	const original = await encoder(
		format,
		sharp(buffer, { limitInputPixels: settings.maxSourcePixels }).rotate(),
	).toBuffer({ resolveWithObject: true });

	const storageKey = `${prefix}/original.${format.extension}`;
	const variants = [];
	const variantFiles = [];

	for (const size of settings.imageSizes) {
		const generated = await createVariant(buffer, format, size, prefix, {
			limitInputPixels: settings.maxSourcePixels,
		});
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
			for (const variantFile of processed.variantFiles) {
				await storage.write(variantFile.storageKey, variantFile.data);
			}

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

		const filename = sanitizeFilename(input.filename, {
			extension: asset.extension,
			fallback: `image-${id}`,
		});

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
		if (!asset) {
			return null;
		}

		const settings = await repository.getSettings();
		const { format } = await inspectImage(file, settings);

		if (format.extension !== asset.extension || format.mimeType !== asset.mime_type) {
			throw new RangeError('Edited images must keep their original JPEG or PNG format');
		}

		const prefix = storagePrefix(asset.storage_key);
		const processed = await processImage(file.buffer, format, settings, prefix);

		await storage.replace(processed.storageKey, processed.originalData);
		for (const variantFile of processed.variantFiles) {
			await storage.replace(variantFile.storageKey, variantFile.data);
		}

		const updated = await repository.replaceImage(id, {
			byteSize: processed.byteSize,
			height: processed.height,
			sha256: processed.sha256,
			variants: processed.variants,
			width: processed.width,
		});

		if (!updated) {
			return null;
		}

		return {
			byte_size: processed.byteSize,
			height: processed.height,
			id,
			width: processed.width,
		};
	}

	async function updateSettings(nextSettings, actorId) {
		const previousSettings = await repository.getSettings();
		const plan = createVariantSyncPlan(previousSettings.imageSizes, nextSettings.imageSizes);
		const assets = plan.generate.length > 0 || plan.remove.length > 0
			? await repository.listReadyAssetsForVariantSync()
			: [];

		let generatedVariants = 0;
		let removedVariants = 0;

		// Build new/changed derivatives first. If this fails, the stored settings
		// remain unchanged and existing configured variants keep working.
		for (const asset of assets) {
			if (plan.generate.length === 0) break;

			const original = await storage.read(asset.storageKey);
			const format = formatFromAsset(asset);
			const prefix = storagePrefix(asset.storageKey);

			for (const size of plan.generate) {
				const generated = await createVariant(original, format, size, prefix, { limitInputPixels: false });

				await storage.replace(generated.variant.storageKey, generated.data);
				await repository.upsertVariant(asset.id, generated.variant);
				generatedVariants += 1;
			}
		}

		await repository.updateSettings(nextSettings, actorId);

		// Old derivatives are removed only after the new configuration is saved.
		// A cleanup failure can therefore leave an unused file, but never a missing
		// derivative required by the active configuration.
		if (plan.remove.length > 0) {
			for (const asset of assets) {
				const prefix = storagePrefix(asset.storageKey);

				for (const name of plan.remove) {
					await storage.delete(`${prefix}/${name}.${asset.extension}`);
				}

				removedVariants += await repository.deleteVariantNames(asset.id, plan.remove);
			}
		}

		return {
			regeneration: {
				assetsProcessed: assets.length,
				generatedVariants,
				removedVariants,
			},
			settings: nextSettings,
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
			for (const asset of removable) {
				await storage.deletePrefix(storagePrefix(asset.storageKey));
			}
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
		updateMetadata,
		updateSettings,
		upload,
	};
}
__OMDN_FILE__

cat > server/modules/media/mediaRepository.js <<'__OMDN_FILE__'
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
					SELECT 1
					FROM media_variants
					WHERE media_variants.media_asset_id = media_assets.id
						AND media_variants.variant_name = 'thumbnail'
				) AS has_thumbnail,
				(
					SELECT COUNT(*)
					FROM post_revision_media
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

	async function listReadyAssetsForVariantSync() {
		const [assets] = await db.execute(
			`SELECT id, storage_key, mime_type, extension
			 FROM media_assets
			 WHERE status = 'ready'
			 ORDER BY id`,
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
				media_asset_id,
				variant_name,
				storage_key,
				mime_type,
				width,
				height,
				byte_size
			 ) VALUES (?, ?, ?, ?, ?, ?, ?)
			 ON DUPLICATE KEY UPDATE
				storage_key = VALUES(storage_key),
				mime_type = VALUES(mime_type),
				width = VALUES(width),
				height = VALUES(height),
				byte_size = VALUES(byte_size)`,
			[
				assetId,
				variant.name,
				variant.storageKey,
				variant.mimeType,
				variant.width,
				variant.height,
				variant.byteSize,
			],
		);
	}

	async function deleteVariantNames(assetId, names) {
		if (names.length === 0) return 0;
		const placeholders = names.map(() => '?').join(', ');
		const [result] = await db.execute(
			`DELETE FROM media_variants
			 WHERE media_asset_id = ?
				AND variant_name IN (${placeholders})`,
			[assetId, ...names],
		);
		return result.affectedRows;
	}

	async function findMetadata(id) {
		const [[asset]] = await db.execute(
			`SELECT id, extension, original_filename, default_alt_text, title, caption, description
			 FROM media_assets
			 WHERE id = ? AND status = 'ready'
			 LIMIT 1`,
			[id],
		);
		return asset ?? null;
	}

	async function findForImageEdit(id) {
		const [[asset]] = await db.execute(
			`SELECT id, uuid, storage_key, mime_type, extension
			 FROM media_assets
			 WHERE id = ? AND status = 'ready'
			 LIMIT 1`,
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
				`UPDATE media_assets
				 SET width = ?, height = ?, byte_size = ?, sha256 = ?
				 WHERE id = ? AND status = 'ready'`,
				[
					image.width,
					image.height,
					image.byteSize,
					image.sha256,
					id,
				],
			);

			if (result.affectedRows === 0) {
				await connection.rollback();
				return 0;
			}

			await connection.execute(
				`DELETE FROM media_variants WHERE media_asset_id = ?`,
				[id],
			);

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
			`SELECT
				media_assets.id,
				media_assets.storage_key,
				COUNT(post_revision_media.media_asset_id) AS reference_count
			 FROM media_assets
			 LEFT JOIN post_revision_media
				ON post_revision_media.media_asset_id = media_assets.id
			 WHERE media_assets.id IN (${placeholders})
				AND media_assets.status = 'ready'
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
		const [result] = await db.execute(
			`DELETE FROM media_assets WHERE id IN (${placeholders})`,
			ids,
		);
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
		findFile,
		findForDeletion,
		findForImageEdit,
		findMetadata,
		findPublicFile,
		getSettings,
		list,
		listReadyAssetsForVariantSync,
		replaceImage,
		deleteVariantNames,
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

function normalizeVariant(variant) {
	return {
		byteSize: Number(variant.byte_size),
		height: Number(variant.height),
		name: variant.variant_name,
		width: Number(variant.width),
	};
}
__OMDN_FILE__

cat > server/modules/media/localMediaStorage.js <<'__OMDN_FILE__'
import { mkdir, readFile, rm, rmdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

export default function createLocalMediaStorage(root) {
	const resolvedRoot = path.resolve(root);

	function resolveKey(key) {
		const resolved = path.resolve(root, key);

		if (!resolved.startsWith(`${resolvedRoot}${path.sep}`)) {
			throw new RangeError('Invalid media storage key');
		}

		return resolved;
	}

	async function ensureParent(key) {
		const filename = resolveKey(key);
		await mkdir(path.dirname(filename), { recursive: true });
		return filename;
	}

	async function removeEmptyParents(start) {
		let current = start;

		while (current !== resolvedRoot && current.startsWith(`${resolvedRoot}${path.sep}`)) {
			try {
				await rmdir(current);
			} catch (error) {
				if (error?.code === 'ENOENT') {
					current = path.dirname(current);
					continue;
				}

				if (error?.code === 'ENOTEMPTY' || error?.code === 'EEXIST') {
					break;
				}

				throw error;
			}

			current = path.dirname(current);
		}
	}

	return {
		async delete(key) {
			await rm(resolveKey(key), { force: true });
		},

		async deletePrefix(prefix) {
			const directory = resolveKey(prefix);
			await rm(directory, { force: true, recursive: true });
			await removeEmptyParents(path.dirname(directory));
		},

		read(key) {
			return readFile(resolveKey(key));
		},

		async replace(key, data) {
			const filename = await ensureParent(key);
			await writeFile(filename, data);
		},

		async write(key, data) {
			const filename = await ensureParent(key);
			await writeFile(filename, data, { flag: 'wx' });
		},
	};
}
__OMDN_FILE__

cat > server/modules/media/mediaController.js <<'__OMDN_FILE__'
import { z } from 'zod';
import { supportedImageMimeTypes, supportedImageTypes } from './mediaPolicy.js';

const sizeSchema = z
	.object({
		fit: z.enum(['cover', 'inside']),
		height: z.number().int().min(16).max(8000),
		name: z
			.string()
			.trim()
			.min(1)
			.max(40)
			.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u),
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
		maxUploadBytes: z
			.number()
			.int()
			.min(1024)
			.max(50 * 1024 * 1024),
	})
	.strict()
	.superRefine((settings, context) => {
		if (new Set(settings.acceptedMimeTypes).size !== settings.acceptedMimeTypes.length)
			context.addIssue({ code: 'custom', message: 'Accepted formats must be unique', path: ['acceptedMimeTypes'] });
		if (new Set(settings.imageSizes.map(({ name }) => name)).size !== settings.imageSizes.length)
			context.addIssue({ code: 'custom', message: 'Image size names must be unique', path: ['imageSizes'] });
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

const bulkDeleteSchema = z
	.object({
		ids: z.array(z.number().int().positive()).min(1).max(200),
	})
	.strict();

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

export default function createMediaController(repository, service, storage) {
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
			if (!input.success)
				return res.status(400).json({ status: false, message: 'Invalid media settings', errors: input.error.flatten().fieldErrors });
			try {
				const result = await service.updateSettings(input.data, req.auth.user.id);
				return res.json({
					status: true,
					message:
						result.regeneration.generatedVariants > 0 || result.regeneration.removedVariants > 0
							? `Media settings saved; ${result.regeneration.generatedVariants} variant(s) generated and ${result.regeneration.removedVariants} removed`
							: 'Media settings saved',
					data: result.settings,
					regeneration: result.regeneration,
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
			if (!input.success)
				return res.status(400).json({ status: false, message: 'Invalid image metadata', errors: input.error.flatten().fieldErrors });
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
				if (result.blocked.length > 0)
					return res.status(409).json({
						status: false,
						message: 'This image is used by post revisions and cannot be deleted',
						data: result,
					});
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
__OMDN_FILE__

cat > server/modules/media/mediaSettingsRegeneration.test.js <<'__OMDN_FILE__'
import sharp from 'sharp';
import { describe, expect, it, vi } from 'vitest';
import createMediaService from './mediaService';

const baseSettings = {
	acceptedMimeTypes: ['image/jpeg', 'image/png'],
	imageSizes: [
		{ fit: 'cover', height: 64, name: 'thumbnail', width: 64 },
	],
	maxSourceHeight: 3000,
	maxSourcePixels: 9_000_000,
	maxSourceWidth: 3000,
	maxUploadBytes: 5_000_000,
};

async function jpegBuffer() {
	return sharp({
		create: {
			background: '#ffffff',
			channels: 3,
			height: 180,
			width: 320,
		},
	})
		.jpeg()
		.toBuffer();
}

describe('media settings variant regeneration', () => {
	it('generates a newly added size for every ready image', async () => {
		const original = await jpegBuffer();
		const nextSettings = {
			...baseSettings,
			imageSizes: [
				...baseSettings.imageSizes,
				{ fit: 'inside', height: 600, name: 'medium', width: 600 },
			],
		};

		const repository = {
			deleteVariantNames: vi.fn(),
			getSettings: vi.fn().mockResolvedValue(baseSettings),
			listReadyAssetsForVariantSync: vi.fn().mockResolvedValue([
				{
					extension: 'jpg',
					id: 1,
					mimeType: 'image/jpeg',
					storageKey: '2026/08/one/original.jpg',
				},
				{
					extension: 'jpg',
					id: 2,
					mimeType: 'image/jpeg',
					storageKey: 'ab/two/original.jpg',
				},
			]),
			updateSettings: vi.fn().mockResolvedValue(nextSettings),
			upsertVariant: vi.fn(),
		};

		const storage = {
			delete: vi.fn(),
			read: vi.fn().mockResolvedValue(original),
			replace: vi.fn(),
		};

		const result = await createMediaService(repository, storage).updateSettings(nextSettings, 7);

		expect(storage.read).toHaveBeenCalledTimes(2);
		expect(storage.replace).toHaveBeenCalledTimes(2);
		expect(storage.replace.mock.calls[0][0]).toBe('2026/08/one/medium.jpg');
		expect(storage.replace.mock.calls[1][0]).toBe('ab/two/medium.jpg');
		expect(repository.upsertVariant).toHaveBeenCalledTimes(2);
		expect(repository.updateSettings).toHaveBeenCalledWith(nextSettings, 7);
		expect(result.regeneration).toEqual({
			assetsProcessed: 2,
			generatedVariants: 2,
			removedVariants: 0,
		});
	});

	it('rebuilds only a size whose dimensions or fit changed', async () => {
		const original = await jpegBuffer();
		const nextSettings = {
			...baseSettings,
			imageSizes: [
				{ fit: 'cover', height: 96, name: 'thumbnail', width: 96 },
			],
		};
		const repository = {
			deleteVariantNames: vi.fn(),
			getSettings: vi.fn().mockResolvedValue(baseSettings),
			listReadyAssetsForVariantSync: vi.fn().mockResolvedValue([
				{
					extension: 'jpg',
					id: 1,
					mimeType: 'image/jpeg',
					storageKey: '2026/08/one/original.jpg',
				},
			]),
			updateSettings: vi.fn().mockResolvedValue(nextSettings),
			upsertVariant: vi.fn(),
		};
		const storage = {
			delete: vi.fn(),
			read: vi.fn().mockResolvedValue(original),
			replace: vi.fn(),
		};

		const result = await createMediaService(repository, storage).updateSettings(nextSettings, 7);

		expect(storage.replace).toHaveBeenCalledTimes(1);
		expect(storage.replace.mock.calls[0][0]).toBe('2026/08/one/thumbnail.jpg');
		expect(result.regeneration.generatedVariants).toBe(1);
	});

	it('removes derivatives for a deleted size without rebuilding originals', async () => {
		const previousSettings = {
			...baseSettings,
			imageSizes: [
				...baseSettings.imageSizes,
				{ fit: 'inside', height: 600, name: 'medium', width: 600 },
			],
		};
		const nextSettings = baseSettings;
		const repository = {
			deleteVariantNames: vi.fn().mockResolvedValue(1),
			getSettings: vi.fn().mockResolvedValue(previousSettings),
			listReadyAssetsForVariantSync: vi.fn().mockResolvedValue([
				{
					extension: 'jpg',
					id: 1,
					mimeType: 'image/jpeg',
					storageKey: '2026/08/one/original.jpg',
				},
			]),
			updateSettings: vi.fn().mockResolvedValue(nextSettings),
			upsertVariant: vi.fn(),
		};
		const storage = {
			delete: vi.fn(),
			read: vi.fn(),
			replace: vi.fn(),
		};

		const result = await createMediaService(repository, storage).updateSettings(nextSettings, 7);

		expect(storage.read).not.toHaveBeenCalled();
		expect(storage.delete).toHaveBeenCalledWith('2026/08/one/medium.jpg');
		expect(repository.deleteVariantNames).toHaveBeenCalledWith(1, ['medium']);
		expect(result.regeneration).toEqual({
			assetsProcessed: 1,
			generatedVariants: 0,
			removedVariants: 1,
		});
	});

	it('does not scan the media library when image sizes did not change', async () => {
		const repository = {
			deleteVariantNames: vi.fn(),
			getSettings: vi.fn().mockResolvedValue(baseSettings),
			listReadyAssetsForVariantSync: vi.fn(),
			updateSettings: vi.fn().mockResolvedValue(baseSettings),
			upsertVariant: vi.fn(),
		};
		const storage = {
			delete: vi.fn(),
			read: vi.fn(),
			replace: vi.fn(),
		};

		const result = await createMediaService(repository, storage).updateSettings(baseSettings, 7);

		expect(repository.listReadyAssetsForVariantSync).not.toHaveBeenCalled();
		expect(storage.read).not.toHaveBeenCalled();
		expect(result.regeneration.assetsProcessed).toBe(0);
	});
});
__OMDN_FILE__

echo "Media settings regeneration support applied."

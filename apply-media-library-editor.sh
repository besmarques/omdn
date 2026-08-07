#!/usr/bin/env bash
set -euo pipefail

if [[ ! -f package.json || ! -d src || ! -d server ]]; then
	echo "Run this script from the OMDN repository root."
	exit 1
fi

mkdir -p \
	shared/utils \
	server/database/migrations \
	server/modules/media \
	server/modules/admin \
	src/api \
	src/components/admin \
	src/components/media \
	src/lib \
	src/pages \
	src/query \
	src/routes

cat > shared/utils/naming.js <<'__OMDN_FILE__'
function escapeRegExp(value) {
	return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function sanitizeName(
	value,
	{
		fallback = 'item',
		lowercase = true,
		maxLength = 120,
		separator = '-',
	} = {},
) {
	const safeSeparator = String(separator || '-').slice(0, 1) || '-';
	const escapedSeparator = escapeRegExp(safeSeparator);

	let normalized = String(value ?? '')
		.normalize('NFKD')
		.replace(/\p{M}+/gu, '')
		.replace(/ß/gu, 'ss')
		.replace(/æ/gu, 'ae')
		.replace(/œ/gu, 'oe')
		.replace(/ø/gu, 'o')
		.replace(/đ/gu, 'd')
		.replace(/ł/gu, 'l');

	if (lowercase) {
		normalized = normalized.toLowerCase();
	}

	normalized = normalized
		.replace(/[^a-zA-Z0-9]+/g, safeSeparator)
		.replace(new RegExp(`${escapedSeparator}+`, 'g'), safeSeparator)
		.replace(new RegExp(`^${escapedSeparator}|${escapedSeparator}$`, 'g'), '');

	const limit = Math.max(1, Number(maxLength) || 120);
	normalized = normalized.slice(0, limit).replace(new RegExp(`${escapedSeparator}$`), '');

	if (normalized) {
		return normalized;
	}

	const safeFallback = String(fallback ?? 'item')
		.normalize('NFKD')
		.replace(/\p{M}+/gu, '')
		.replace(/[^a-zA-Z0-9]+/g, safeSeparator)
		.replace(new RegExp(`${escapedSeparator}+`, 'g'), safeSeparator)
		.replace(new RegExp(`^${escapedSeparator}|${escapedSeparator}$`, 'g'), '')
		.slice(0, limit);

	return lowercase ? (safeFallback || 'item').toLowerCase() : safeFallback || 'item';
}

export function sanitizeFilename(
	value,
	{
		extension,
		fallback = 'file',
		maxLength = 255,
		separator = '-',
	} = {},
) {
	const source = String(value ?? '').trim();
	const dotIndex = source.lastIndexOf('.');
	const sourceBase = dotIndex > 0 ? source.slice(0, dotIndex) : source;
	const sourceExtension = dotIndex > 0 ? source.slice(dotIndex + 1) : '';
	const cleanedExtension = sanitizeName(extension ?? sourceExtension, {
		fallback: '',
		maxLength: 16,
		separator: '',
	});

	const extensionLength = cleanedExtension ? cleanedExtension.length + 1 : 0;
	const baseMaxLength = Math.max(1, maxLength - extensionLength);
	const cleanedBase = sanitizeName(sourceBase, {
		fallback,
		maxLength: baseMaxLength,
		separator,
	});

	return cleanedExtension ? `${cleanedBase}.${cleanedExtension}` : cleanedBase;
}

__OMDN_FILE__

cat > shared/utils/naming.test.js <<'__OMDN_FILE__'
import { describe, expect, it } from 'vitest';
import { sanitizeFilename, sanitizeName } from './naming';

describe('shared naming utilities', () => {
	it('creates reusable safe names without accents, spaces, or special characters', () => {
		expect(sanitizeName('  Olá, São João & Café!!!  ')).toBe('ola-sao-joao-cafe');
	});

	it('sanitizes filenames while preserving their extension', () => {
		expect(sanitizeFilename('Bolo de Natal (Versão Final) 01.JPG')).toBe('bolo-de-natal-versao-final-01.jpg');
	});

	it('can force the real extension instead of trusting a supplied filename', () => {
		expect(sanitizeFilename('photo.exe', { extension: 'png' })).toBe('photo.png');
	});
});

__OMDN_FILE__

cat > server/database/migrations/015_add_media_metadata.sql <<'__OMDN_FILE__'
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
				COUNT(post_revision_media.media_asset_id) AS reference_count
			 FROM media_assets
			 LEFT JOIN post_revision_media
				ON post_revision_media.media_asset_id = media_assets.id
			 WHERE media_assets.status = 'ready'
			 GROUP BY media_assets.id
			 ORDER BY media_assets.created_at DESC, media_assets.id DESC`,
		);
		const [variants] = await db.execute(
			`SELECT media_asset_id, variant_name, width, height, byte_size
			 FROM media_variants
			 ORDER BY media_asset_id, width`,
		);

		const variantsByAssetId = new Map();
		for (const variant of variants) {
			const assetId = Number(variant.media_asset_id);
			const assetVariants = variantsByAssetId.get(assetId) ?? [];
			assetVariants.push(normalizeVariant(variant));
			variantsByAssetId.set(assetId, assetVariants);
		}

		return assets.map((asset) => {
			const id = Number(asset.id);
			return {
				...asset,
				byte_size: Number(asset.byte_size),
				height: Number(asset.height),
				id,
				reference_count: Number(asset.reference_count),
				variants: variantsByAssetId.get(id) ?? [],
				width: Number(asset.width),
			};
		});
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
		replaceImage,
		updateMetadata,
		updateSettings,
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
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

export default function createLocalMediaStorage(root) {
	function resolveKey(key) {
		const resolved = path.resolve(root, key);
		if (!resolved.startsWith(`${path.resolve(root)}${path.sep}`)) throw new RangeError('Invalid media storage key');
		return resolved;
	}

	async function ensureParent(key) {
		const filename = resolveKey(key);
		await mkdir(path.dirname(filename), { recursive: true });
		return filename;
	}

	return {
		async deletePrefix(prefix) {
			await rm(resolveKey(prefix), { force: true, recursive: true });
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

function encoder(format, pipeline) {
	return format.extension === 'jpg'
		? pipeline.jpeg({ quality: 88, mozjpeg: true })
		: pipeline.png({ compressionLevel: 9 });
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

async function processImage(buffer, format, settings, prefix) {
	const original = await encoder(
		format,
		sharp(buffer, { limitInputPixels: settings.maxSourcePixels }).rotate(),
	).toBuffer({ resolveWithObject: true });

	const storageKey = `${prefix}/original.${format.extension}`;
	const variants = [];
	const variantFiles = [];

	for (const size of settings.imageSizes) {
		const processed = await encoder(
			format,
			sharp(buffer, { limitInputPixels: settings.maxSourcePixels })
				.rotate()
				.resize({
					fit: size.fit,
					height: size.height,
					withoutEnlargement: true,
					width: size.width,
				}),
		).toBuffer({ resolveWithObject: true });

		const variantKey = `${prefix}/${size.name}.${format.extension}`;
		variantFiles.push({ data: processed.data, storageKey: variantKey });
		variants.push({
			byteSize: processed.data.length,
			height: processed.info.height,
			mimeType: format.mimeType,
			name: size.name,
			storageKey: variantKey,
			width: processed.info.width,
		});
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
		const prefix = `${uuid.slice(0, 2)}/${uuid}`;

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
		upload,
	};
}

__OMDN_FILE__

cat > server/modules/media/mediaService.test.js <<'__OMDN_FILE__'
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
				{ id: 1, referenceCount: 0, storageKey: 'aa/uuid-one/original.jpg' },
				{ id: 2, referenceCount: 3, storageKey: 'bb/uuid-two/original.jpg' },
			]),
		};
		const storage = { deletePrefix: vi.fn().mockResolvedValue() };
		const result = await createMediaService(repository, storage).deleteMany([1, 2]);
		expect(repository.deleteMany).toHaveBeenCalledWith([1]);
		expect(storage.deletePrefix).toHaveBeenCalledWith('aa/uuid-one');
		expect(result.deletedIds).toEqual([1]);
		expect(result.blocked).toEqual([{ id: 2, referenceCount: 3 }]);
	});
});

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
				return res.json({ status: true, data: await repository.updateSettings(input.data, req.auth.user.id) });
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

cat > server/modules/admin/adminRoutes.js <<'__OMDN_FILE__'
import express from 'express';
import multer from 'multer';

import requirePermission from '#server/modules/auth/shared/middleware/requirePermission';

export default function createAdminRoutes({
	adminAccessController,
	articleController,
	contentTypeController,
	editPostController,
	mediaController,
	postLifecycleController,
	recipeController,
	testAdminAccessController,
}) {
	const router = express.Router();

	const upload = multer({
		storage: multer.memoryStorage(),
		limits: {
			fileSize: 50 * 1024 * 1024,
			files: 1,
		},
	});

	router.get(
		'/test',
		requirePermission('users.manage'),
		testAdminAccessController,
	);

	router.get(
		'/users',
		requirePermission('users.manage'),
		adminAccessController.listUsers,
	);

	router.post(
		'/users',
		requirePermission('users.manage'),
		adminAccessController.createUser,
	);

	router.put(
		'/users/:id',
		requirePermission('users.manage'),
		adminAccessController.updateUser,
	);

	router.get(
		'/roles',
		requirePermission('roles.manage'),
		adminAccessController.listRoles,
	);

	router.post(
		'/roles',
		requirePermission('roles.manage'),
		adminAccessController.createRole,
	);

	router.put(
		'/roles/:id',
		requirePermission('roles.manage'),
		adminAccessController.updateRole,
	);

	router.post(
		'/recipes',
		requirePermission('posts.create'),
		recipeController,
	);

	router.post(
		'/articles',
		requirePermission('posts.create'),
		articleController,
	);

	router.get('/media', mediaController.list);

	router.post(
		'/media',
		upload.single('image'),
		mediaController.upload,
	);

	router.post(
		'/media/bulk-delete',
		mediaController.bulkDelete,
	);

	router.put(
		'/media/:id/image',
		upload.single('image'),
		mediaController.replaceImage,
	);

	router.put(
		'/media/:id',
		mediaController.updateMetadata,
	);

	router.delete(
		'/media/:id',
		mediaController.deleteOne,
	);

	router.get(
		'/media/settings',
		mediaController.settings,
	);

	router.put(
		'/media/settings',
		mediaController.updateSettings,
	);

	router.get(
		'/media/:id/files/:variant',
		mediaController.file,
	);

	router.get(
		'/content-types/:contentType',
		contentTypeController.get,
	);

	router.post(
		'/content-types/:contentType/categories',
		contentTypeController.createCategory,
	);

	router.post(
		'/content-types/:contentType/tags',
		contentTypeController.createTag,
	);

	router.get(
		'/content-types/:contentType/posts/:id',
		editPostController.get,
	);

	router.put(
		'/content-types/:contentType/posts/:id',
		editPostController.update,
	);

	router.post(
		'/content-types/:contentType/posts/:id/actions/:action',
		postLifecycleController,
	);

	router.put(
		'/content-types/:contentType/:taxonomy/:id',
		contentTypeController.updateTaxonomy,
	);

	router.delete(
		'/content-types/:contentType/:taxonomy/:id',
		contentTypeController.deleteTaxonomy,
	);

	router.patch(
		'/content-types/:contentType/archive-seo',
		contentTypeController.updateArchiveSeo,
	);

	return router;
}

__OMDN_FILE__

cat > src/api/mediaApi.js <<'__OMDN_FILE__'
import { requestApi } from './authApi';

export const getMedia = () => requestApi('/api/admin/media');
export const getMediaSettings = () => requestApi('/api/admin/media/settings');
export const uploadMedia = (form) => requestApi('/api/admin/media', { body: form, method: 'POST' });
export const replaceMediaImage = ({ id, form }) =>
	requestApi(`/api/admin/media/${id}/image`, { body: form, method: 'PUT' });
export const updateMediaMetadata = ({ id, ...metadata }) =>
	requestApi(`/api/admin/media/${id}`, { body: JSON.stringify(metadata), method: 'PUT' });
export const deleteMedia = (id) => requestApi(`/api/admin/media/${id}`, { method: 'DELETE' });
export const bulkDeleteMedia = (ids) =>
	requestApi('/api/admin/media/bulk-delete', { body: JSON.stringify({ ids }), method: 'POST' });
export const updateMediaSettings = (settings) =>
	requestApi('/api/admin/media/settings', { body: JSON.stringify(settings), method: 'PUT' });

__OMDN_FILE__

cat > src/query/mediaQuery.js <<'__OMDN_FILE__'
import {
	useMutation,
	useQuery,
	useQueryClient,
} from '@tanstack/react-query';

import {
	bulkDeleteMedia,
	deleteMedia,
	getMedia,
	getMediaSettings,
	replaceMediaImage,
	updateMediaMetadata,
	updateMediaSettings,
	uploadMedia,
} from '../api/mediaApi';

export const mediaKey = ['admin', 'media'];
export const mediaSettingsKey = ['admin', 'media', 'settings'];

function useMediaQuery(key, request, fallback, options = {}) {
	return useQuery({
		meta: { private: true },
		queryKey: key,
		queryFn: async () => {
			const result = await request();
			if (!result.ok) throw new Error(result.body?.message ?? fallback);
			return result.body.data;
		},
		...options,
	});
}

export function useMedia(options = {}) {
	return useMediaQuery(mediaKey, getMedia, 'Unable to load media', options);
}

export function useMediaSettings(options = {}) {
	return useMediaQuery(mediaSettingsKey, getMediaSettings, 'Unable to load media settings', options);
}

function useMediaMutation(mutationFn) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn,
		onSuccess: (result) =>
			result.ok ? queryClient.invalidateQueries({ queryKey: mediaKey }) : undefined,
	});
}

export function useUploadMedia() {
	return useMediaMutation(uploadMedia);
}

export function useReplaceMediaImage() {
	return useMediaMutation(replaceMediaImage);
}

export function useUpdateMediaMetadata() {
	return useMediaMutation(updateMediaMetadata);
}

export function useDeleteMedia() {
	return useMediaMutation(deleteMedia);
}

export function useBulkDeleteMedia() {
	return useMediaMutation(bulkDeleteMedia);
}

export function useUpdateMediaSettings() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: updateMediaSettings,
		onSuccess: (result) =>
			result.ok ? queryClient.invalidateQueries({ queryKey: mediaSettingsKey }) : undefined,
	});
}

__OMDN_FILE__

cat > src/routes/admin-media.jsx <<'__OMDN_FILE__'
import { redirect } from 'react-router';
import AdminMediaPage from '../pages/AdminMediaPage';
import { principalContext } from '#framework/contexts';

export function loader({ context }) {
	const permissions = context.get(principalContext).permissions;
	if (!permissions.some((permission) => ['posts.create', 'posts.edit_own', 'posts.edit_all', 'settings.manage'].includes(permission)))
		throw redirect('/admin');
	return { canManageMedia: permissions.includes('settings.manage') };
}

export default function AdminMediaRoute({ loaderData }) {
	return <AdminMediaPage canManageMedia={loaderData.canManageMedia} />;
}

__OMDN_FILE__

cat > src/pages/AdminMediaPage.jsx <<'__OMDN_FILE__'
import { useState } from 'react';
import { useAdminEditorDrawer } from '../components/admin/AdminEditorDrawer';
import MediaImageEditor from '../components/media/MediaImageEditor';
import {
	useBulkDeleteMedia,
	useDeleteMedia,
	useMedia,
	useUploadMedia,
} from '../query/mediaQuery';

function formatBytes(bytes) {
	const value = Number(bytes);
	if (!Number.isFinite(value) || value <= 0) return '0 B';
	const units = ['B', 'KB', 'MB', 'GB'];
	const unitIndex = Math.min(Math.floor(Math.log(value) / Math.log(1024)), units.length - 1);
	return `${(value / 1024 ** unitIndex).toFixed(unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`;
}

export default function AdminMediaPage({ canManageMedia = false }) {
	const { openEditor } = useAdminEditorDrawer();
	const media = useMedia();
	const upload = useUploadMedia();
	const deleteMedia = useDeleteMedia();
	const bulkDelete = useBulkDeleteMedia();
	const [message, setMessage] = useState('');
	const [selected, setSelected] = useState(() => new Set());

	async function submit(event) {
		event.preventDefault();
		const formElement = event.currentTarget;
		const form = new FormData(formElement);
		const result = await upload.mutateAsync(form);
		setMessage(result.body?.message ?? (result.ok ? 'Image uploaded and variants generated' : 'Unable to upload image'));
		if (result.ok) formElement.reset();
	}

	function toggleSelected(id) {
		setSelected((current) => {
			const next = new Set(current);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});
	}

	function editAsset(asset) {
		setMessage('');
		openEditor({
			content: <MediaImageEditor asset={asset} />,
			description: 'Crop, rotate, flip and edit the metadata for this media asset.',
			title: asset.original_filename,
		});
	}

	async function removeOne(asset) {
		if (asset.reference_count > 0) {
			setMessage('This image is used by post revisions and cannot be deleted.');
			return;
		}
		if (!globalThis.confirm(`Delete ${asset.original_filename}? This cannot be undone.`)) return;
		const result = await deleteMedia.mutateAsync(asset.id);
		setMessage(result.body?.message ?? (result.ok ? 'Image deleted' : 'Unable to delete image'));
		if (result.ok) {
			setSelected((current) => {
				const next = new Set(current);
				next.delete(asset.id);
				return next;
			});
		}
	}

	async function removeSelected() {
		const ids = [...selected];
		if (ids.length === 0) return;
		if (!globalThis.confirm(`Delete ${ids.length} selected image(s)? Images currently used by posts will be kept.`)) return;
		const result = await bulkDelete.mutateAsync(ids);
		setMessage(result.body?.message ?? (result.ok ? 'Selected images processed' : 'Unable to delete selected images'));
		if (result.ok) {
			const deletedIds = new Set(result.body?.data?.deletedIds ?? []);
			setSelected((current) => new Set([...current].filter((id) => !deletedIds.has(id))));
		}
	}

	if (media.isPending)
		return (
			<main className="p-6">
				<h1>Media Library</h1>
				<p>Loading…</p>
			</main>
		);

	if (media.error)
		return (
			<main className="p-6">
				<h1>Media Library</h1>
				<p role="alert">{media.error.message}</p>
			</main>
		);

	const allSelected = media.data.length > 0 && media.data.every(({ id }) => selected.has(id));

	return (
		<main className="grid gap-8 p-6">
			<div>
				<h1 className="text-4xl font-bold">Media Library</h1>
				<p className="mt-2 text-sm text-muted-foreground">Upload, edit and manage reusable images.</p>
			</div>

			<form className="grid max-w-xl gap-3" encType="multipart/form-data" onSubmit={submit}>
				<label>
					Image
					<input accept=".jpg,.jpeg,.png,image/jpeg,image/png" name="image" required type="file" />
				</label>
				<label>
					Default alt text
					<input maxLength="500" name="defaultAltText" />
				</label>
				<button disabled={upload.isPending} type="submit">
					{upload.isPending ? 'Processing…' : 'Upload image'}
				</button>
			</form>

			{message && <p role="status">{message}</p>}

			{canManageMedia && media.data.length > 0 && (
				<div className="flex flex-wrap items-center gap-3 border-y py-3">
					<button
						type="button"
						onClick={() => setSelected(allSelected ? new Set() : new Set(media.data.map(({ id }) => id)))}
					>
						{allSelected ? 'Clear selection' : 'Select all'}
					</button>
					<span className="text-sm text-muted-foreground">{selected.size} selected</span>
					<button disabled={selected.size === 0 || bulkDelete.isPending} type="button" onClick={removeSelected}>
						{bulkDelete.isPending ? 'Deleting…' : 'Delete selected'}
					</button>
				</div>
			)}

			<section aria-label="Images" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
				{media.data.map((asset) => {
					const thumbnail = asset.variants.some(({ name }) => name === 'thumbnail') ? 'thumbnail' : 'original';
					const version = encodeURIComponent(asset.updated_at ?? '');

					return (
						<article key={asset.id} className="grid content-start gap-3 rounded-md border p-3">
							{canManageMedia && (
								<label className="flex items-center gap-2 text-sm">
									<input checked={selected.has(asset.id)} type="checkbox" onChange={() => toggleSelected(asset.id)} />
									Select
								</label>
							)}

							<button
								className="overflow-hidden rounded text-left"
								disabled={!canManageMedia}
								type="button"
								onClick={() => editAsset(asset)}
							>
								<img
									alt={asset.default_alt_text || ''}
									className="aspect-square w-full object-cover transition-transform hover:scale-[1.02]"
									loading="lazy"
									src={`/api/admin/media/${asset.id}/files/${thumbnail}?v=${version}`}
								/>
							</button>

							<strong className="break-all">{asset.original_filename}</strong>
							{asset.title && <span>{asset.title}</span>}
							<span className="text-sm text-muted-foreground">
								{asset.width} × {asset.height} · {asset.mime_type} · {formatBytes(asset.byte_size)}
							</span>
							<span className="text-sm text-muted-foreground">{asset.variants.length} generated sizes</span>
							<span className="text-sm text-muted-foreground">
								{asset.reference_count > 0 ? `Used in ${asset.reference_count} post revision(s)` : 'Not currently used'}
							</span>
							{asset.default_alt_text && <span className="text-sm">Alt: {asset.default_alt_text}</span>}
							{asset.caption && <span className="text-sm">{asset.caption}</span>}

							{canManageMedia && (
								<div className="flex flex-wrap gap-2">
									<button type="button" onClick={() => editAsset(asset)}>
										Edit image
									</button>
									<button
										disabled={deleteMedia.isPending || asset.reference_count > 0}
										title={asset.reference_count > 0 ? 'This image is used by post revisions' : undefined}
										type="button"
										onClick={() => removeOne(asset)}
									>
										Delete
									</button>
								</div>
							)}
						</article>
					);
				})}
				{media.data.length === 0 && <p>No images uploaded yet.</p>}
			</section>
		</main>
	);
}

__OMDN_FILE__

cat > src/components/admin/AdminEditorDrawer.jsx <<'__OMDN_FILE__'
import {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from 'react';

const AdminEditorDrawerContext = createContext(null);

export function AdminEditorDrawerFooter({ children }) {
	return (
		<footer className="flex shrink-0 items-center justify-end gap-2 border-t bg-background px-6 py-4">
			{children}
		</footer>
	);
}

export function AdminEditorDrawerProvider({
	children,
	sidebarCollapsed,
}) {
	const [editor, setEditor] = useState(null);
	const panelRef = useRef(null);
	const previousFocusRef = useRef(null);

	const openEditor = useCallback((nextEditor) => {
		setEditor(nextEditor);
	}, []);

	const closeEditor = useCallback(() => {
		setEditor(null);
	}, []);

	useEffect(() => {
		if (!editor) {
			return undefined;
		}

		previousFocusRef.current = globalThis.document?.activeElement ?? null;
		const previousOverflow = globalThis.document?.body?.style.overflow;

		if (globalThis.document?.body) {
			globalThis.document.body.style.overflow = 'hidden';
		}

		queueMicrotask(() => panelRef.current?.focus());

		return () => {
			if (globalThis.document?.body) {
				globalThis.document.body.style.overflow = previousOverflow ?? '';
			}

			previousFocusRef.current?.focus?.();
		};
	}, [editor]);

	const contextValue = useMemo(
		() => ({
			closeEditor,
			isEditorOpen: Boolean(editor),
			openEditor,
		}),
		[closeEditor, editor, openEditor],
	);

	return (
		<AdminEditorDrawerContext.Provider value={contextValue}>
			{children}

			{editor && (
				<>
					<div
						aria-hidden="true"
						className="fixed inset-0 z-40 cursor-default bg-black/5"
					/>

					<section
						aria-describedby={editor.description ? 'admin-editor-drawer-description' : undefined}
						aria-labelledby="admin-editor-drawer-title"
						aria-modal="true"
						className={`fixed bottom-0 right-0 top-10 z-50 grid min-w-0 grid-rows-[auto_minmax(0,1fr)] border-l bg-background shadow-2xl outline-none animate-in slide-in-from-right duration-200 ${
							sidebarCollapsed
								? 'left-0 md:left-[4.5rem]'
								: 'left-0 md:left-[13rem]'
						}`}
						ref={panelRef}
						role="dialog"
						tabIndex={-1}
						onKeyDown={(event) => {
							if (event.key === 'Escape') {
								event.preventDefault();
								event.stopPropagation();
							}
						}}
					>
						<header className="border-b px-6 py-4">
							<h2 className="text-xl font-semibold" id="admin-editor-drawer-title">
								{editor.title}
							</h2>

							{editor.description && (
								<p
									className="mt-1 text-sm text-muted-foreground"
									id="admin-editor-drawer-description"
								>
									{editor.description}
								</p>
							)}
						</header>

						<div className="min-h-0 min-w-0 overflow-hidden">
							{editor.content}
						</div>
					</section>
				</>
			)}
		</AdminEditorDrawerContext.Provider>
	);
}

export function useAdminEditorDrawer() {
	const context = useContext(AdminEditorDrawerContext);

	if (!context) {
		throw new Error('useAdminEditorDrawer must be used inside AdminEditorDrawerProvider');
	}

	return context;
}

__OMDN_FILE__

cat > src/components/admin/AdminLayout.jsx <<'__OMDN_FILE__'
import { useState } from 'react';
import { Outlet } from 'react-router';

import { BackofficeI18nProvider } from '../../i18n/BackofficeI18n';
import AdminBar from './AdminBar';
import {
	AdminEditorDrawerProvider,
} from './AdminEditorDrawer';
import AdminSidebar from './AdminSidebar';

function hasAnyPermission(account, permissions) {
	return permissions.some((permission) =>
		account.permissions.includes(permission),
	);
}

export default function AdminLayout({ account }) {
	const [sidebarCollapsed, setSidebarCollapsed] =
		useState(false);

	const canCreatePosts =
		account.permissions.includes('posts.create');

	const canManagePosts = hasAnyPermission(account, [
		'posts.edit_own',
		'posts.edit_all',
		'posts.review_all',
	]);

	return (
		<BackofficeI18nProvider
			locale={account.backofficeLocale}
		>
			<AdminEditorDrawerProvider
				sidebarCollapsed={sidebarCollapsed}
			>
				<div className="min-h-screen bg-muted/30">
					<AdminBar account={account} />

					<div
						className={`grid min-h-[calc(100vh-2.5rem)] transition-[grid-template-columns] duration-200 ${
							sidebarCollapsed
								? 'md:grid-cols-[4.5rem_minmax(0,1fr)]'
								: 'md:grid-cols-[13rem_minmax(0,1fr)]'
						}`}
					>
						<AdminSidebar
							account={account}
							canCreatePosts={canCreatePosts}
							canManagePosts={canManagePosts}
							collapsed={sidebarCollapsed}
							onCollapsedChange={
								setSidebarCollapsed
							}
						/>

						<div className="min-w-0">
							<Outlet />
						</div>
					</div>
				</div>
			</AdminEditorDrawerProvider>
		</BackofficeI18nProvider>
	);
}

__OMDN_FILE__

cat > src/components/media/MediaImageEditor.jsx <<'__OMDN_FILE__'
import { useMemo, useState } from 'react';
import Cropper from 'react-easy-crop';

import {
	AdminEditorDrawerFooter,
	useAdminEditorDrawer,
} from '../admin/AdminEditorDrawer';
import { createEditedImageBlob } from '../../lib/imageEditing';
import {
	useReplaceMediaImage,
	useUpdateMediaMetadata,
} from '../../query/mediaQuery';

const aspectPresets = Object.freeze([
	{ label: 'Original', value: 'original' },
	{ label: 'Square · 1:1', value: '1' },
	{ label: 'Landscape · 4:3', value: String(4 / 3) },
	{ label: 'Photo · 3:2', value: String(3 / 2) },
	{ label: 'Wide · 16:9', value: String(16 / 9) },
]);

function metadataFromAsset(asset) {
	return {
		caption: asset.caption ?? '',
		defaultAltText: asset.default_alt_text ?? '',
		description: asset.description ?? '',
		filename: asset.original_filename,
		title: asset.title ?? '',
	};
}

function normalizeRotation(value) {
	return ((value % 360) + 360) % 360;
}

export default function MediaImageEditor({ asset }) {
	const { closeEditor } = useAdminEditorDrawer();
	const replaceImage = useReplaceMediaImage();
	const updateMetadata = useUpdateMediaMetadata();
	const [metadata, setMetadata] = useState(() => metadataFromAsset(asset));
	const [crop, setCrop] = useState({ x: 0, y: 0 });
	const [cropPixels, setCropPixels] = useState(null);
	const [zoom, setZoom] = useState(1);
	const [rotation, setRotation] = useState(0);
	const [aspectPreset, setAspectPreset] = useState('original');
	const [flipHorizontal, setFlipHorizontal] = useState(false);
	const [flipVertical, setFlipVertical] = useState(false);
	const [imageChanged, setImageChanged] = useState(false);
	const [message, setMessage] = useState('');

	const source = `/api/admin/media/${asset.id}/files/original?v=${encodeURIComponent(
		asset.updated_at ?? '',
	)}`;

	const aspect = useMemo(() => {
		if (aspectPreset !== 'original') {
			return Number(aspectPreset);
		}

		const quarterTurn = normalizeRotation(rotation) % 180 !== 0;
		return quarterTurn
			? asset.height / asset.width
			: asset.width / asset.height;
	}, [aspectPreset, asset.height, asset.width, rotation]);

	const saving = replaceImage.isPending || updateMetadata.isPending;

	function markCrop(nextCrop) {
		setCrop(nextCrop);
		setImageChanged(true);
	}

	function markZoom(nextZoom) {
		setZoom(nextZoom);
		setImageChanged(true);
	}

	function rotateBy(degrees) {
		setRotation((current) => current + degrees);
		setImageChanged(true);
	}

	function chooseAspect(value) {
		setAspectPreset(value);
		setImageChanged(true);
	}

	function resetImage() {
		setCrop({ x: 0, y: 0 });
		setCropPixels(null);
		setZoom(1);
		setRotation(0);
		setAspectPreset('original');
		setFlipHorizontal(false);
		setFlipVertical(false);
		setImageChanged(false);
		setMessage('');
	}

	async function save(event) {
		event.preventDefault();
		setMessage('');

		try {
			if (imageChanged) {
				if (!cropPixels) {
					setMessage('The image editor is still preparing the crop area.');
					return;
				}

				const blob = await createEditedImageBlob({
					cropPixels,
					flipHorizontal,
					flipVertical,
					mimeType: asset.mime_type,
					rotation,
					source,
				});

				const form = new FormData();
				form.set('image', blob, metadata.filename);

				const imageResult = await replaceImage.mutateAsync({
					form,
					id: asset.id,
				});

				if (!imageResult.ok) {
					setMessage(imageResult.body?.message ?? 'Unable to save image changes');
					return;
				}
			}

			const metadataResult = await updateMetadata.mutateAsync({
				id: asset.id,
				...metadata,
			});

			if (!metadataResult.ok) {
				setMessage(metadataResult.body?.message ?? 'Unable to save image metadata');
				return;
			}

			closeEditor();
		} catch (error) {
			setMessage(error instanceof Error ? error.message : 'Unable to save image changes');
		}
	}

	return (
		<form className="grid h-full min-h-0 grid-rows-[minmax(0,1fr)_auto]" onSubmit={save}>
			<div className="grid min-h-0 gap-6 overflow-y-auto p-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(20rem,0.8fr)]">
				<section className="grid min-w-0 content-start gap-4">
					<div className="relative min-h-[28rem] overflow-hidden rounded-lg border bg-black xl:min-h-[36rem]">
						<Cropper
							aspect={aspect}
							crop={crop}
							image={source}
							maxZoom={4}
							minZoom={1}
							rotation={rotation}
							showGrid
							zoom={zoom}
							onCropChange={markCrop}
							onCropComplete={(_area, pixels) => setCropPixels(pixels)}
							onZoomChange={markZoom}
						/>
					</div>

					<div className="grid gap-4 rounded-lg border p-4">
						<div className="grid gap-2">
							<label className="text-sm font-medium" htmlFor={`media-aspect-${asset.id}`}>
								Crop ratio
							</label>
							<select
								className="h-9 rounded-md border bg-background px-3 text-sm"
								id={`media-aspect-${asset.id}`}
								value={aspectPreset}
								onChange={(event) => chooseAspect(event.target.value)}
							>
								{aspectPresets.map((preset) => (
									<option key={preset.value} value={preset.value}>
										{preset.label}
									</option>
								))}
							</select>
						</div>

						<div className="grid gap-2">
							<div className="flex items-center justify-between gap-4">
								<label className="text-sm font-medium" htmlFor={`media-zoom-${asset.id}`}>
									Zoom
								</label>
								<span className="text-sm text-muted-foreground">{zoom.toFixed(2)}×</span>
							</div>
							<input
								id={`media-zoom-${asset.id}`}
								max="4"
								min="1"
								step="0.01"
								type="range"
								value={zoom}
								onChange={(event) => markZoom(Number(event.target.value))}
							/>
						</div>

						<div className="flex flex-wrap gap-2">
							<button className="rounded-md border px-3 py-2 text-sm" type="button" onClick={() => rotateBy(-90)}>
								Rotate left
							</button>
							<button className="rounded-md border px-3 py-2 text-sm" type="button" onClick={() => rotateBy(90)}>
								Rotate right
							</button>
							<button
								aria-pressed={flipHorizontal}
								className="rounded-md border px-3 py-2 text-sm"
								type="button"
								onClick={() => {
									setFlipHorizontal((current) => !current);
									setImageChanged(true);
								}}
							>
								Flip horizontal
							</button>
							<button
								aria-pressed={flipVertical}
								className="rounded-md border px-3 py-2 text-sm"
								type="button"
								onClick={() => {
									setFlipVertical((current) => !current);
									setImageChanged(true);
								}}
							>
								Flip vertical
							</button>
							<button className="rounded-md border px-3 py-2 text-sm" type="button" onClick={resetImage}>
								Reset image
							</button>
						</div>

						{(flipHorizontal || flipVertical) && (
							<p className="text-xs text-muted-foreground">
								Flip is applied to the cropped result when you save.
							</p>
						)}
					</div>
				</section>

				<aside className="grid min-w-0 content-start gap-4">
					<div className="rounded-lg border p-4">
						<h3 className="font-semibold">Image information</h3>
						<dl className="mt-3 grid gap-2 text-sm">
							<div className="flex justify-between gap-4">
								<dt className="text-muted-foreground">Dimensions</dt>
								<dd>{asset.width} × {asset.height}</dd>
							</div>
							<div className="flex justify-between gap-4">
								<dt className="text-muted-foreground">Type</dt>
								<dd>{asset.mime_type}</dd>
							</div>
							<div className="flex justify-between gap-4">
								<dt className="text-muted-foreground">Usage</dt>
								<dd>{asset.reference_count} revision(s)</dd>
							</div>
						</dl>
					</div>

					<label className="grid gap-1 text-sm">
						<span className="font-medium">Filename</span>
						<input
							className="h-9 rounded-md border bg-background px-3"
							maxLength="255"
							value={metadata.filename}
							onChange={(event) => setMetadata({ ...metadata, filename: event.target.value })}
						/>
					</label>

					<label className="grid gap-1 text-sm">
						<span className="font-medium">Alt text</span>
						<input
							className="h-9 rounded-md border bg-background px-3"
							maxLength="500"
							value={metadata.defaultAltText}
							onChange={(event) => setMetadata({ ...metadata, defaultAltText: event.target.value })}
						/>
					</label>

					<label className="grid gap-1 text-sm">
						<span className="font-medium">Title</span>
						<input
							className="h-9 rounded-md border bg-background px-3"
							maxLength="255"
							value={metadata.title}
							onChange={(event) => setMetadata({ ...metadata, title: event.target.value })}
						/>
					</label>

					<label className="grid gap-1 text-sm">
						<span className="font-medium">Caption</span>
						<textarea
							className="min-h-24 rounded-md border bg-background p-3"
							maxLength="2000"
							value={metadata.caption}
							onChange={(event) => setMetadata({ ...metadata, caption: event.target.value })}
						/>
					</label>

					<label className="grid gap-1 text-sm">
						<span className="font-medium">Description</span>
						<textarea
							className="min-h-32 rounded-md border bg-background p-3"
							maxLength="5000"
							value={metadata.description}
							onChange={(event) => setMetadata({ ...metadata, description: event.target.value })}
						/>
					</label>

					{asset.reference_count > 0 && (
						<p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
							This image is already used by post revisions. Saving image changes updates every place that uses this media asset.
						</p>
					)}

					{message && <p role="alert" className="text-sm">{message}</p>}
				</aside>
			</div>

			<AdminEditorDrawerFooter>
				<button
					className="rounded-md border px-4 py-2 text-sm"
					disabled={saving}
					type="button"
					onClick={closeEditor}
				>
					Cancel
				</button>
				<button
					className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground"
					disabled={saving}
					type="submit"
				>
					{saving ? 'Saving…' : 'Save changes'}
				</button>
			</AdminEditorDrawerFooter>
		</form>
	);
}

__OMDN_FILE__

cat > src/lib/imageEditing.js <<'__OMDN_FILE__'
function degreesToRadians(degrees) {
	return (degrees * Math.PI) / 180;
}

export function getRotatedSize(width, height, rotation) {
	const radians = degreesToRadians(rotation);
	const sin = Math.abs(Math.sin(radians));
	const cos = Math.abs(Math.cos(radians));

	return {
		height: Math.round(width * sin + height * cos),
		width: Math.round(width * cos + height * sin),
	};
}

function loadImage(source) {
	return new Promise((resolve, reject) => {
		const image = new Image();
		image.onload = () => resolve(image);
		image.onerror = () => reject(new Error('Unable to load image for editing'));
		image.src = source;
	});
}

function canvasToBlob(canvas, mimeType) {
	return new Promise((resolve, reject) => {
		canvas.toBlob(
			(blob) => {
				if (blob) {
					resolve(blob);
					return;
				}

				reject(new Error('Unable to create edited image'));
			},
			mimeType,
			mimeType === 'image/jpeg' ? 0.92 : undefined,
		);
	});
}

function clampCrop(crop, width, height) {
	const x = Math.max(0, Math.min(Math.round(crop.x), width - 1));
	const y = Math.max(0, Math.min(Math.round(crop.y), height - 1));
	const cropWidth = Math.max(1, Math.min(Math.round(crop.width), width - x));
	const cropHeight = Math.max(1, Math.min(Math.round(crop.height), height - y));

	return {
		height: cropHeight,
		width: cropWidth,
		x,
		y,
	};
}

export async function createEditedImageBlob({
	cropPixels,
	flipHorizontal = false,
	flipVertical = false,
	mimeType,
	rotation = 0,
	source,
}) {
	const image = await loadImage(source);
	const sourceWidth = image.naturalWidth || image.width;
	const sourceHeight = image.naturalHeight || image.height;
	const rotatedSize = getRotatedSize(sourceWidth, sourceHeight, rotation);

	const rotationCanvas = document.createElement('canvas');
	rotationCanvas.width = rotatedSize.width;
	rotationCanvas.height = rotatedSize.height;

	const rotationContext = rotationCanvas.getContext('2d');
	if (!rotationContext) {
		throw new Error('Image editing is not supported by this browser');
	}

	if (mimeType === 'image/jpeg') {
		rotationContext.fillStyle = '#ffffff';
		rotationContext.fillRect(0, 0, rotationCanvas.width, rotationCanvas.height);
	}

	rotationContext.translate(rotationCanvas.width / 2, rotationCanvas.height / 2);
	rotationContext.rotate(degreesToRadians(rotation));
	rotationContext.drawImage(image, -sourceWidth / 2, -sourceHeight / 2);

	const crop = clampCrop(
		cropPixels ?? {
			height: rotationCanvas.height,
			width: rotationCanvas.width,
			x: 0,
			y: 0,
		},
		rotationCanvas.width,
		rotationCanvas.height,
	);

	const outputCanvas = document.createElement('canvas');
	outputCanvas.width = crop.width;
	outputCanvas.height = crop.height;

	const outputContext = outputCanvas.getContext('2d');
	if (!outputContext) {
		throw new Error('Image editing is not supported by this browser');
	}

	if (mimeType === 'image/jpeg') {
		outputContext.fillStyle = '#ffffff';
		outputContext.fillRect(0, 0, outputCanvas.width, outputCanvas.height);
	}

	outputContext.save();
	outputContext.translate(
		flipHorizontal ? outputCanvas.width : 0,
		flipVertical ? outputCanvas.height : 0,
	);
	outputContext.scale(flipHorizontal ? -1 : 1, flipVertical ? -1 : 1);
	outputContext.drawImage(
		rotationCanvas,
		crop.x,
		crop.y,
		crop.width,
		crop.height,
		0,
		0,
		crop.width,
		crop.height,
	);
	outputContext.restore();

	return canvasToBlob(outputCanvas, mimeType);
}

__OMDN_FILE__

cat > src/lib/imageEditing.test.js <<'__OMDN_FILE__'
import { describe, expect, it } from 'vitest';
import { getRotatedSize } from './imageEditing';

describe('image editing helpers', () => {
	it('swaps rectangular dimensions for a quarter turn', () => {
		expect(getRotatedSize(1200, 800, 90)).toEqual({
			height: 1200,
			width: 800,
		});
	});

	it('keeps dimensions for a half turn', () => {
		expect(getRotatedSize(1200, 800, 180)).toEqual({
			height: 800,
			width: 1200,
		});
	});
});

__OMDN_FILE__

if [[ "${OMDN_SKIP_NPM_INSTALL:-0}" != "1" ]]; then
	npm install react-easy-crop@6.2.3 --save
fi

echo
echo "Media Library editor update applied."
echo "Next: npm run db:migrate"
echo "Then: npm test"

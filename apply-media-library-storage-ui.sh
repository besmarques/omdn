#!/usr/bin/env bash
set -euo pipefail

if [ ! -f package.json ]; then
  echo "Run this script from the OMDN repository root."
  exit 1
fi

if [ ! -f src/components/media/MediaImageEditor.jsx ]; then
  echo "The reusable media editor is not present. Apply the previous media editor update first."
  exit 1
fi

mkdir -p "server/application"
cat > server/application/createApplicationServices.js <<'__OMDN_FILE__'
import createMailService from '#server/mail/createMailService';
import createSessionMiddleware from '#server/middleware/sessionMiddleware';
import createDeletedAccountCleanupRepository from '#server/modules/account/deletedAccountCleanup/deletedAccountCleanupRepository';
import createDeletedAccountCleanupWorker from '#server/modules/account/deletedAccountCleanup/deletedAccountCleanupWorker';
import createAdminAccessRepository from '#server/modules/admin/access/adminAccessRepository';
import createAuthEventOutboxRepository from '#server/modules/auth/shared/events/authEventOutboxRepository';
import createAuthEventOutboxWorker from '#server/modules/auth/shared/events/authEventOutboxWorker';
import createAuthEventRepository from '#server/modules/auth/shared/events/authEventRepository';
import createAuthEventService from '#server/modules/auth/shared/events/authEventService';
import requireAuth from '#server/modules/auth/shared/middleware/requireAuth';
import createMySqlRateLimitStore from '#server/modules/auth/shared/middleware/mySqlRateLimitStore';
import resolvePrincipal from '#server/modules/auth/shared/middleware/resolvePrincipal';
import createMediaRepository from '#server/modules/media/mediaRepository';
import createContentTypeSettingsRepository from '#server/modules/content/contentTypeSettingsRepository';
import createPublicArticleRepository from '#server/modules/content/articles/publicArticleRepository';
import createPublicArticleService from '#server/modules/content/articles/publicArticleService';
import createPublicationScheduleRepository from '#server/modules/content/publication/publicationScheduleRepository';
import createPublicationScheduleWorker from '#server/modules/content/publication/publicationScheduleWorker';
import createPublicRecipeRepository from '#server/modules/content/recipes/publicRecipeRepository';
import createPublicRecipeService from '#server/modules/content/recipes/publicRecipeService';

export default function createApplicationServices(db, config) {
	const session = createSessionMiddleware(
		db,
		config.session,
	);

	const authEventRepository =
		createAuthEventRepository(db);

	const authEventOutboxRepository =
		createAuthEventOutboxRepository(db);

	const authEventService =
		createAuthEventService(
			authEventOutboxRepository,
		);

	const authEventOutboxWorker =
		createAuthEventOutboxWorker({
			authEventRepository,
			outboxRepository:
				authEventOutboxRepository,
		});

	const deletedAccountCleanupRepository =
		createDeletedAccountCleanupRepository(db);

	const deletedAccountCleanupWorker =
		createDeletedAccountCleanupWorker({
			repository:
				deletedAccountCleanupRepository,
		});

	const mail = createMailService(config);

	const publicRecipes =
		createPublicRecipeService(
			createPublicRecipeRepository(db),
		);

	const publicArticles =
		createPublicArticleService(
			createPublicArticleRepository(db),
		);

	const contentTypeSettings =
		createContentTypeSettingsRepository(db);

	const adminAccessRepository =
		createAdminAccessRepository(db);

	const mediaRepository =
		createMediaRepository(db);

	const publicationScheduleWorker =
		createPublicationScheduleWorker({
			repository:
				createPublicationScheduleRepository(db),
		});

	const framework = Object.freeze({
		adminAccess: Object.freeze({
			listRoles: adminAccessRepository.listRoles,
			listUsers: adminAccessRepository.listUsers,
		}),
		contentTypeSettings,
		media: Object.freeze({
			list: mediaRepository.list,
		}),
		publicArticles,
		publicBaseUrl: config.publicBaseUrl,
		publicRecipes,
	});

	return Object.freeze({
		authenticated: requireAuth(db),
		authEventService,

		createRateLimitStore: (namespace) =>
			createMySqlRateLimitStore(
				db,
				namespace,
			),

		framework,
		mail,
		publicArticles,
		publicRecipes,
		resolvePrincipal: resolvePrincipal(db),
		session,

		workers: Object.freeze([
			authEventOutboxWorker,
			deletedAccountCleanupWorker,
			publicationScheduleWorker,
		]),
	});
}
__OMDN_FILE__

mkdir -p "server/modules/media"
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

mkdir -p "server/modules/media"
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

mkdir -p "server/modules/media"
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

mkdir -p "server/modules/media"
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
		expect(asset.storageKey).toMatch(/^\d{4}\/\d{2}\/[0-9a-f-]+\/original\.png$/u);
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
				{ id: 1, referenceCount: 0, storageKey: '2026/08/uuid-one/original.jpg' },
				{ id: 2, referenceCount: 3, storageKey: 'bb/uuid-two/original.jpg' },
			]),
		};
		const storage = { deletePrefix: vi.fn().mockResolvedValue() };
		const result = await createMediaService(repository, storage).deleteMany([1, 2]);
		expect(repository.deleteMany).toHaveBeenCalledWith([1]);
		expect(storage.deletePrefix).toHaveBeenCalledWith('2026/08/uuid-one');
		expect(result.deletedIds).toEqual([1]);
		expect(result.blocked).toEqual([{ id: 2, referenceCount: 3 }]);
	});
});

__OMDN_FILE__

mkdir -p "src/routes"
cat > src/routes/admin-media.jsx <<'__OMDN_FILE__'
import { redirect } from 'react-router';

import AdminMediaPage from '../pages/AdminMediaPage';

import {
	applicationServicesContext,
	principalContext,
} from '#framework/contexts';

const mediaPermissions = [
	'posts.create',
	'posts.edit_own',
	'posts.edit_all',
	'settings.manage',
];

export async function loader({ context }) {
	const principal = context.get(principalContext);
	const canUseMedia = principal.permissions.some((permission) =>
		mediaPermissions.includes(permission),
	);

	if (!canUseMedia) {
		throw redirect('/admin');
	}

	const { media } = context.get(applicationServicesContext);

	return {
		canManageMedia: principal.permissions.includes('settings.manage'),
		media: await media.list(),
	};
}

export default function AdminMediaRoute({ loaderData }) {
	return (
		<AdminMediaPage
			canManageMedia={loaderData.canManageMedia}
			initialMedia={loaderData.media}
		/>
	);
}
__OMDN_FILE__

mkdir -p "src/pages"
cat > src/pages/AdminMediaPage.jsx <<'__OMDN_FILE__'
import { Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { useAdminEditorDrawer } from '../components/admin/AdminEditorDrawer';
import MediaImageEditor from '../components/media/MediaImageEditor';
import { Button } from '../components/ui/button';
import {
	useBulkDeleteMedia,
	useDeleteMedia,
	useMedia,
	useUploadMedia,
} from '../query/mediaQuery';

export default function AdminMediaPage({
	canManageMedia = false,
	initialMedia = [],
}) {
	const { openEditor } = useAdminEditorDrawer();
	const media = useMedia({
		initialData: initialMedia,
		staleTime: 60_000,
	});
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

		setMessage(
			result.body?.message ??
				(result.ok
					? 'Image uploaded and variants generated'
					: 'Unable to upload image'),
		);

		if (result.ok) {
			formElement.reset();
		}
	}

	function toggleSelected(id) {
		setSelected((current) => {
			const next = new Set(current);

			if (next.has(id)) {
				next.delete(id);
			} else {
				next.add(id);
			}

			return next;
		});
	}

	function editAsset(asset) {
		setMessage('');

		openEditor({
			content: <MediaImageEditor asset={asset} />,
			description:
				'Crop, rotate, flip and edit the metadata for this media asset.',
			title: asset.original_filename,
		});
	}

	async function removeOne(asset) {
		if (asset.reference_count > 0) {
			setMessage(
				'This image is used by post revisions and cannot be deleted.',
			);
			return;
		}

		if (
			!globalThis.confirm(
				`Delete ${asset.original_filename}? This cannot be undone.`,
			)
		) {
			return;
		}

		const result = await deleteMedia.mutateAsync(asset.id);

		setMessage(
			result.body?.message ??
				(result.ok
					? 'Image deleted'
					: 'Unable to delete image'),
		);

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

		if (ids.length === 0) {
			return;
		}

		if (
			!globalThis.confirm(
				`Delete ${ids.length} selected image(s)? Images currently used by posts will be kept.`,
			)
		) {
			return;
		}

		const result = await bulkDelete.mutateAsync(ids);

		setMessage(
			result.body?.message ??
				(result.ok
					? 'Selected images processed'
					: 'Unable to delete selected images'),
		);

		if (result.ok) {
			const deletedIds = new Set(
				result.body?.data?.deletedIds ?? [],
			);

			setSelected(
				(current) =>
					new Set(
						[...current].filter(
							(id) => !deletedIds.has(id),
						),
					),
			);
		}
	}

	if (media.error) {
		return (
			<main className="p-6">
				<h1>Media Library</h1>
				<p role="alert">{media.error.message}</p>
			</main>
		);
	}

	const assets = media.data ?? [];
	const allSelected =
		assets.length > 0 &&
		assets.every(({ id }) => selected.has(id));

	return (
		<main className="grid gap-8 p-6">
			<div>
				<h1 className="text-4xl font-bold">Media Library</h1>
				<p className="mt-2 text-sm text-muted-foreground">
					Upload, edit and manage reusable images.
				</p>
			</div>

			<form
				className="grid max-w-xl gap-3"
				encType="multipart/form-data"
				onSubmit={submit}
			>
				<label>
					Image
					<input
						accept=".jpg,.jpeg,.png,image/jpeg,image/png"
						name="image"
						required
						type="file"
					/>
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

			{canManageMedia && assets.length > 0 && (
				<div className="flex flex-wrap items-center gap-3 border-y py-3">
					<button
						type="button"
						onClick={() =>
							setSelected(
								allSelected
									? new Set()
									: new Set(
											assets.map(({ id }) => id),
										),
							),
						}
					>
						{allSelected ? 'Clear selection' : 'Select all'}
					</button>

					<span className="text-sm text-muted-foreground">
						{selected.size} selected
					</span>

					<button
						disabled={
							selected.size === 0 ||
							bulkDelete.isPending
						}
						type="button"
						onClick={removeSelected}
					>
						{bulkDelete.isPending
							? 'Deleting…'
							: 'Delete selected'}
					</button>
				</div>
			)}

			<section
				aria-label="Images"
				className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4"
			>
				{assets.map((asset) => {
					const thumbnail = asset.has_thumbnail
						? 'thumbnail'
						: 'original';
					const version = encodeURIComponent(
						asset.updated_at ?? '',
					);

					return (
						<article
							className="group relative overflow-hidden rounded-md border bg-background"
							key={asset.id}
						>
							{canManageMedia && (
								<label className="absolute left-2 top-2 z-10 flex size-8 cursor-pointer items-center justify-center rounded-md bg-background/90 shadow-sm backdrop-blur">
									<span className="sr-only">
										Select {asset.original_filename}
									</span>
									<input
										checked={selected.has(asset.id)}
										type="checkbox"
										onChange={() => toggleSelected(asset.id)}
									/>
								</label>
							)}

							{canManageMedia && (
								<div className="absolute right-2 top-2 z-10 flex gap-1">
									<Button
										aria-label={`Edit ${asset.original_filename}`}
										className="size-8 shadow-sm"
										size="icon"
										title="Edit image"
										type="button"
										variant="secondary"
										onClick={() => editAsset(asset)}
									>
										<Pencil aria-hidden="true" className="size-4" />
									</Button>

									<Button
										aria-label={`Delete ${asset.original_filename}`}
										className="size-8 shadow-sm"
										disabled={
											deleteMedia.isPending ||
											asset.reference_count > 0
										}
										size="icon"
										title={
											asset.reference_count > 0
												? 'This image is used by post revisions'
												: 'Delete image'
										}
										type="button"
										variant="destructive"
										onClick={() => removeOne(asset)}
									>
										<Trash2 aria-hidden="true" className="size-4" />
									</Button>
								</div>
							)}

							<img
								alt={asset.default_alt_text || ''}
								className="aspect-square w-full object-cover"
								loading="lazy"
								src={`/api/admin/media/${asset.id}/files/${thumbnail}?v=${version}`}
							/>

							<div className="p-3">
								<strong className="block truncate" title={asset.original_filename}>
									{asset.original_filename}
								</strong>
							</div>
						</article>
					);
				})}

				{assets.length === 0 && (
					<p>No images uploaded yet.</p>
				)}
			</section>
		</main>
	);
}
__OMDN_FILE__

echo "Media Library storage, loading, and gallery UI update applied."
echo "Run: npm test"

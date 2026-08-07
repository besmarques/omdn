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
	if (asset.mimeType === 'image/jpeg' && asset.extension === 'jpg') return formats.jpeg;
	if (asset.mimeType === 'image/png' && asset.extension === 'png') return formats.png;
	throw new RangeError(`Unsupported stored image format for media asset ${asset.id}`);
}

function sameImageSize(left, right) {
	return left?.fit === right?.fit && left?.height === right?.height && left?.width === right?.width;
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
	if (!file) throw new RangeError('Choose an image to upload');
	if (file.size > settings.maxUploadBytes) throw new RangeError('The image exceeds the configured upload limit');

	let metadata;
	try {
		metadata = await sharp(file.buffer, { limitInputPixels: settings.maxSourcePixels }).metadata();
	} catch {
		throw new RangeError('The uploaded file is not a valid JPEG or PNG image');
	}

	const format = formats[metadata.format];
	if (!format || !settings.acceptedMimeTypes.includes(format.mimeType)) throw new RangeError('That image format is not accepted');
	if (!metadata.width || !metadata.height || metadata.width > settings.maxSourceWidth || metadata.height > settings.maxSourceHeight) {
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
			.resize({ fit: size.fit, height: size.height, withoutEnlargement: true, width: size.width }),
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
	const original = await encoder(format, sharp(buffer, { limitInputPixels: settings.maxSourcePixels }).rotate()).toBuffer({ resolveWithObject: true });
	const storageKey = `${prefix}/original.${format.extension}`;
	const variants = [];
	const variantFiles = [];

	for (const size of settings.imageSizes) {
		const generated = await createVariant(buffer, format, size, prefix, { limitInputPixels: settings.maxSourcePixels });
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
			for (const variantFile of processed.variantFiles) await storage.write(variantFile.storageKey, variantFile.data);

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
		const filename = sanitizeFilename(input.filename, { extension: asset.extension, fallback: `image-${id}` });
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
		if (!asset) return null;
		const settings = await repository.getSettings();
		const { format } = await inspectImage(file, settings);
		if (format.extension !== asset.extension || format.mimeType !== asset.mime_type) {
			throw new RangeError('Edited images must keep their original JPEG or PNG format');
		}

		const prefix = storagePrefix(asset.storage_key);
		const processed = await processImage(file.buffer, format, settings, prefix);
		await storage.replace(processed.storageKey, processed.originalData);
		for (const variantFile of processed.variantFiles) await storage.replace(variantFile.storageKey, variantFile.data);
		const updated = await repository.replaceImage(id, {
			byteSize: processed.byteSize,
			height: processed.height,
			sha256: processed.sha256,
			variants: processed.variants,
			width: processed.width,
		});
		if (!updated) return null;
		return { byte_size: processed.byteSize, height: processed.height, id, width: processed.width };
	}

	async function updateSettings(nextSettings, actorId) {
		const previousSettings = await repository.getSettings();
		const plan = createVariantSyncPlan(previousSettings.imageSizes, nextSettings.imageSizes);
		await repository.updateSettings(nextSettings, actorId);

		if (plan.generate.length === 0 && plan.remove.length === 0) {
			return { settings: nextSettings, sync: null };
		}

		const snapshot = await repository.getVariantSyncSnapshot();
		return {
			settings: nextSettings,
			sync: {
				generate: plan.generate,
				maxAssetId: snapshot.maxAssetId,
				remove: plan.remove,
				totalAssets: snapshot.totalAssets,
			},
		};
	}

	async function syncVariantBatch({ batchSize = 20, generate = [], lastAssetId = 0, maxAssetId, remove = [] }) {
		const assets = await repository.listReadyAssetsForVariantSync({
			afterId: lastAssetId,
			limit: batchSize,
			throughId: maxAssetId,
		});
		let generatedVariants = 0;
		let removedVariants = 0;
		let failedCount = 0;
		const failedAssetIds = [];
		let nextLastAssetId = lastAssetId;

		for (const asset of assets) {
			nextLastAssetId = asset.id;
			try {
				const original = await storage.read(asset.storageKey);
				const format = formatFromAsset(asset);
				const prefix = storagePrefix(asset.storageKey);

				for (const size of generate) {
					const generated = await createVariant(original, format, size, prefix, { limitInputPixels: false });
					await storage.replace(generated.variant.storageKey, generated.data);
					await repository.upsertVariant(asset.id, generated.variant);
					generatedVariants += 1;
				}

				for (const name of remove) await storage.delete(`${prefix}/${name}.${asset.extension}`);
				removedVariants += await repository.deleteVariantNames(asset.id, remove);
			} catch (error) {
				failedCount += 1;
				failedAssetIds.push(asset.id);
				console.error('Unable to synchronize media variants for asset', {
					assetId: asset.id,
					error: error.message,
				});
			}
		}

		return {
			assetsProcessed: assets.length,
			done: assets.length < batchSize,
			failedAssetIds,
			failedCount,
			generatedVariants,
			lastAssetId: nextLastAssetId,
			removedVariants,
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
			for (const asset of removable) await storage.deletePrefix(storagePrefix(asset.storageKey));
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
		syncVariantBatch,
		updateMetadata,
		updateSettings,
		upload,
	};
}

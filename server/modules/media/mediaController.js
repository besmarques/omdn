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
		if (new Set(settings.acceptedMimeTypes).size !== settings.acceptedMimeTypes.length) {
			context.addIssue({ code: 'custom', message: 'Accepted formats must be unique', path: ['acceptedMimeTypes'] });
		}
		if (new Set(settings.imageSizes.map(({ name }) => name)).size !== settings.imageSizes.length) {
			context.addIssue({ code: 'custom', message: 'Image size names must be unique', path: ['imageSizes'] });
		}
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

const bulkDeleteSchema = z.object({ ids: z.array(z.number().int().positive()).min(1).max(200) }).strict();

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

export default function createMediaController(repository, service, storage, { jobs = null } = {}) {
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
			if (!input.success) {
				return res.status(400).json({
					status: false,
					message: 'Invalid media settings',
					errors: input.error.flatten().fieldErrors,
				});
			}

			try {
				const result = await service.updateSettings(input.data, req.auth.user.id);
				let job = null;

				if (result.sync?.totalAssets > 0) {
					if (!jobs) throw new Error('Background jobs are not available');
					job = await jobs.enqueue({
						createdByUserId: req.auth.user.id,
						groupKey: 'media.variant-sync',
						notification: {
							actionUrl: '/admin/settings/media',
							audience: 'user',
							message: `${result.sync.totalAssets} existing image(s) will be synchronized in the background.`,
							metadata: {
								processed: 0,
								status: 'pending',
								total: result.sync.totalAssets,
							},
							severity: 'info',
							title: 'Media regeneration queued',
						},
						payload: {
							generate: result.sync.generate,
							maxAssetId: result.sync.maxAssetId,
							remove: result.sync.remove,
							totalAssets: result.sync.totalAssets,
						},
						progressTotal: result.sync.totalAssets,
						type: 'media.variant-sync',
					});
				}

				return res.status(job ? 202 : 200).json({
					status: true,
					message: job ? 'Media settings saved. Existing images will be regenerated in the background.' : 'Media settings saved',
					data: result.settings,
					job: job ? { id: job.id, status: job.status } : null,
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
			if (!input.success) {
				return res.status(400).json({ status: false, message: 'Invalid image metadata', errors: input.error.flatten().fieldErrors });
			}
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
				if (result.blocked.length > 0) {
					return res.status(409).json({
						status: false,
						message: 'This image is used by post revisions and cannot be deleted',
						data: result,
					});
				}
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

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
	it('saves changed media settings without regenerating images inside the request', async () => {
		const nextSettings = {
			...settings,
			imageSizes: [...settings.imageSizes, { fit: 'inside', height: 1200, name: 'hero', width: 1200 }],
		};
		const repository = {
			getSettings: vi.fn().mockResolvedValue(settings),
			getVariantSyncSnapshot: vi.fn().mockResolvedValue({ maxAssetId: 50, totalAssets: 42 }),
			updateSettings: vi.fn(),
		};
		const storage = { read: vi.fn(), replace: vi.fn() };
		const result = await createMediaService(repository, storage).updateSettings(nextSettings, 7);

		expect(repository.updateSettings).toHaveBeenCalledWith(nextSettings, 7);
		expect(storage.read).not.toHaveBeenCalled();
		expect(storage.replace).not.toHaveBeenCalled();
		expect(result.sync).toMatchObject({ maxAssetId: 50, totalAssets: 42 });
		expect(result.sync.generate).toEqual([expect.objectContaining({ name: 'hero' })]);
	});

	it('synchronizes media variants in resumable batches', async () => {
		const original = await sharp({ create: { background: '#00f', channels: 3, height: 100, width: 100 } })
			.jpeg()
			.toBuffer();
		const repository = {
			deleteVariantNames: vi.fn().mockResolvedValue(1),
			listReadyAssetsForVariantSync: vi.fn().mockResolvedValue([
				{ extension: 'jpg', id: 11, mimeType: 'image/jpeg', storageKey: '2026/08/uuid/original.jpg' },
			]),
			upsertVariant: vi.fn(),
		};
		const storage = {
			delete: vi.fn(),
			read: vi.fn().mockResolvedValue(original),
			replace: vi.fn(),
		};
		const result = await createMediaService(repository, storage).syncVariantBatch({
			batchSize: 20,
			generate: [{ fit: 'inside', height: 50, name: 'small', width: 50 }],
			lastAssetId: 5,
			maxAssetId: 11,
			remove: ['legacy'],
		});

		expect(repository.listReadyAssetsForVariantSync).toHaveBeenCalledWith({ afterId: 5, limit: 20, throughId: 11 });
		expect(repository.upsertVariant).toHaveBeenCalledOnce();
		expect(storage.delete).toHaveBeenCalledWith('2026/08/uuid/legacy.jpg');
		expect(result).toMatchObject({ assetsProcessed: 1, done: true, lastAssetId: 11 });
	});

});

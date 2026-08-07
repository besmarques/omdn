import { describe, expect, it, vi } from 'vitest';

import createMediaService from './mediaService';

const baseSettings = {
	acceptedMimeTypes: ['image/jpeg', 'image/png'],
	imageSizes: [
		{
			fit: 'cover',
			height: 64,
			name: 'thumbnail',
			width: 64,
		},
	],
	maxSourceHeight: 3000,
	maxSourcePixels: 9_000_000,
	maxSourceWidth: 3000,
	maxUploadBytes: 5_000_000,
};

function createStorage() {
	return {
		delete: vi.fn(),
		read: vi.fn(),
		replace: vi.fn(),
	};
}

describe('media settings variant regeneration', () => {
	it('creates a background sync plan when a new size is added', async () => {
		const medium = {
			fit: 'inside',
			height: 600,
			name: 'medium',
			width: 600,
		};

		const nextSettings = {
			...baseSettings,
			imageSizes: [
				...baseSettings.imageSizes,
				medium,
			],
		};

		const repository = {
			getSettings: vi
				.fn()
				.mockResolvedValue(baseSettings),

			getVariantSyncSnapshot: vi
				.fn()
				.mockResolvedValue({
					maxAssetId: 42,
					totalAssets: 18,
				}),

			updateSettings: vi
				.fn()
				.mockResolvedValue(nextSettings),
		};

		const storage = createStorage();

		const result = await createMediaService(
			repository,
			storage,
		).updateSettings(nextSettings, 7);

		expect(
			repository.updateSettings,
		).toHaveBeenCalledWith(
			nextSettings,
			7,
		);

		expect(
			repository.getVariantSyncSnapshot,
		).toHaveBeenCalledOnce();

		expect(result).toEqual({
			settings: nextSettings,
			sync: {
				generate: [medium],
				maxAssetId: 42,
				remove: [],
				totalAssets: 18,
			},
		});

		expect(storage.read).not.toHaveBeenCalled();
		expect(storage.replace).not.toHaveBeenCalled();
		expect(storage.delete).not.toHaveBeenCalled();
	});

	it('creates a sync plan only for a size whose dimensions or fit changed', async () => {
		const thumbnail = {
			fit: 'cover',
			height: 96,
			name: 'thumbnail',
			width: 96,
		};

		const nextSettings = {
			...baseSettings,
			imageSizes: [thumbnail],
		};

		const repository = {
			getSettings: vi
				.fn()
				.mockResolvedValue(baseSettings),

			getVariantSyncSnapshot: vi
				.fn()
				.mockResolvedValue({
					maxAssetId: 8,
					totalAssets: 3,
				}),

			updateSettings: vi
				.fn()
				.mockResolvedValue(nextSettings),
		};

		const storage = createStorage();

		const result = await createMediaService(
			repository,
			storage,
		).updateSettings(nextSettings, 7);

		expect(result.sync).toEqual({
			generate: [thumbnail],
			maxAssetId: 8,
			remove: [],
			totalAssets: 3,
		});

		expect(storage.read).not.toHaveBeenCalled();
		expect(storage.replace).not.toHaveBeenCalled();
	});

	it('creates a sync plan to remove derivatives for a deleted size', async () => {
		const previousSettings = {
			...baseSettings,
			imageSizes: [
				...baseSettings.imageSizes,
				{
					fit: 'inside',
					height: 600,
					name: 'medium',
					width: 600,
				},
			],
		};

		const repository = {
			getSettings: vi
				.fn()
				.mockResolvedValue(previousSettings),

			getVariantSyncSnapshot: vi
				.fn()
				.mockResolvedValue({
					maxAssetId: 25,
					totalAssets: 9,
				}),

			updateSettings: vi
				.fn()
				.mockResolvedValue(baseSettings),
		};

		const storage = createStorage();

		const result = await createMediaService(
			repository,
			storage,
		).updateSettings(baseSettings, 7);

		expect(result.sync).toEqual({
			generate: [],
			maxAssetId: 25,
			remove: ['medium'],
			totalAssets: 9,
		});

		expect(storage.read).not.toHaveBeenCalled();
		expect(storage.delete).not.toHaveBeenCalled();
	});

	it('does not create a background sync plan when image sizes did not change', async () => {
		const repository = {
			getSettings: vi
				.fn()
				.mockResolvedValue(baseSettings),

			getVariantSyncSnapshot: vi.fn(),

			updateSettings: vi
				.fn()
				.mockResolvedValue(baseSettings),
		};

		const storage = createStorage();

		const result = await createMediaService(
			repository,
			storage,
		).updateSettings(baseSettings, 7);

		expect(
			repository.getVariantSyncSnapshot,
		).not.toHaveBeenCalled();

		expect(result).toEqual({
			settings: baseSettings,
			sync: null,
		});

		expect(storage.read).not.toHaveBeenCalled();
		expect(storage.replace).not.toHaveBeenCalled();
		expect(storage.delete).not.toHaveBeenCalled();
	});
});

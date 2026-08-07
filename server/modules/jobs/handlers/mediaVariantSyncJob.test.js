import { describe, expect, it, vi } from 'vitest';
import createMediaVariantSyncJob from './mediaVariantSyncJob.js';

describe('media variant sync job', () => {
	it('persists progress between batches', async () => {
		const mediaService = {
			syncVariantBatch: vi.fn().mockResolvedValue({
				assetsProcessed: 20,
				done: false,
				failedAssetIds: [],
				failedCount: 0,
				generatedVariants: 40,
				lastAssetId: 25,
				removedVariants: 0,
			}),
		};
		const result = await createMediaVariantSyncJob(mediaService).process({
			id: 5,
			payload: { generate: [{ name: 'medium' }], maxAssetId: 90, remove: [], totalAssets: 60 },
			progressTotal: 60,
			state: { lastAssetId: 5, processed: 10 },
		});

		expect(result.done).toBe(false);
		expect(result.progressCurrent).toBe(30);
		expect(result.state.lastAssetId).toBe(25);
		expect(result.state.generatedVariants).toBe(40);
		expect(result.notification.metadata).toMatchObject({ processed: 30, status: 'processing', total: 60 });
	});

	it('finishes with a warning when individual images failed', async () => {
		const mediaService = {
			syncVariantBatch: vi.fn().mockResolvedValue({
				assetsProcessed: 2,
				done: true,
				failedAssetIds: [21],
				failedCount: 1,
				generatedVariants: 1,
				lastAssetId: 21,
				removedVariants: 0,
			}),
		};
		const result = await createMediaVariantSyncJob(mediaService).process({
			id: 6,
			payload: { generate: [], maxAssetId: 21, remove: [], totalAssets: 2 },
			progressTotal: 2,
			state: {},
		});
		expect(result.done).toBe(true);
		expect(result.status).toBe('completed_with_errors');
		expect(result.notification).toMatchObject({ reopen: true, severity: 'warning' });
	});
});

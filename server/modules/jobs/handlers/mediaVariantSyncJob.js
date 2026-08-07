const batchSize = 20;

export default function createMediaVariantSyncJob(mediaService) {
	return {
		async process(job) {
			const state = {
				failedAssetIds: Array.isArray(job.state.failedAssetIds)
					? job.state.failedAssetIds
					: [],
				failedCount: Number(job.state.failedCount ?? 0),
				generatedVariants: Number(job.state.generatedVariants ?? 0),
				lastAssetId: Number(job.state.lastAssetId ?? 0),
				processed: Number(job.state.processed ?? 0),
				removedVariants: Number(job.state.removedVariants ?? 0),
			};

			const batch = await mediaService.syncVariantBatch({
				batchSize,
				generate: job.payload.generate ?? [],
				lastAssetId: state.lastAssetId,
				maxAssetId: Number(job.payload.maxAssetId ?? 0),
				remove: job.payload.remove ?? [],
			});

			const nextState = {
				failedAssetIds: [
					...state.failedAssetIds,
					...batch.failedAssetIds,
				].slice(-100),
				failedCount: state.failedCount + batch.failedCount,
				generatedVariants:
					state.generatedVariants + batch.generatedVariants,
				lastAssetId: batch.lastAssetId,
				processed: state.processed + batch.assetsProcessed,
				removedVariants:
					state.removedVariants + batch.removedVariants,
			};

			const total = Number(
				job.progressTotal ?? job.payload.totalAssets ?? 0,
			);
			const done = batch.done;
			const status =
				done && nextState.failedCount > 0
					? 'completed_with_errors'
					: 'completed';

			return {
				done,
				notification: done
					? {
							message:
								nextState.failedCount > 0
									? `${nextState.processed} image(s) processed; ${nextState.failedCount} could not be regenerated.`
									: `${nextState.processed} image(s) processed successfully.`,
							metadata: {
								failed: nextState.failedCount,
								generatedVariants: nextState.generatedVariants,
								jobId: job.id,
								processed: nextState.processed,
								removedVariants: nextState.removedVariants,
								status,
								total,
							},
							reopen: true,
							severity:
								nextState.failedCount > 0 ? 'warning' : 'success',
							title:
								nextState.failedCount > 0
									? 'Media regeneration completed with errors'
									: 'Media regeneration complete',
						}
					: {
							message: `${nextState.processed} of ${total} image(s) processed.`,
							metadata: {
								jobId: job.id,
								processed: nextState.processed,
								status: 'processing',
								total,
							},
							severity: 'info',
							title: 'Regenerating media',
						},
				progressCurrent: nextState.processed,
				progressTotal: total,
				state: nextState,
				status,
			};
		},
	};
}

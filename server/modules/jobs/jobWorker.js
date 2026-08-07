import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

function retryDelayMs(attempts) {
	return Math.min(5 * 60 * 1000, 1000 * 2 ** Math.min(attempts, 8));
}

export default function createJobWorker({
	notifications,
	pollIntervalMs = 1000,
	registry,
	repository,
	staleLockMs = 60 * 1000,
	workerId = randomUUID(),
}) {
	let abortController;
	let loopPromise;
	let running = false;

	async function updateNotification(job, changes) {
		if (!job.notificationId || !changes) return;
		try {
			await notifications.update(job.notificationId, changes);
		} catch (error) {
			console.error('Unable to update background job notification', {
				error: error.message,
				jobId: job.id,
			});
		}
	}

	async function processNext() {
		const job = await repository.claimNext(workerId, staleLockMs);
		if (!job) return false;

		const handler = registry.get(job.type);
		if (!handler) {
			const error = new Error(`No handler is registered for background job type ${job.type}`);
			const failure = await repository.fail(job, workerId, error, 0);
			await updateNotification(job, {
				message: error.message,
				metadata: {
					jobId: job.id,
					status: failure.permanent ? 'failed' : 'retrying',
				},
				reopen: true,
				severity: failure.permanent ? 'error' : 'warning',
				title: failure.permanent ? 'Background job failed' : 'Background job retrying',
			});
			return true;
		}

		try {
			const result = await handler.process(job);
			if (result.done) {
				await repository.complete(job, workerId, result);
			} else {
				await repository.checkpoint(job, workerId, result);
			}
			await updateNotification(job, result.notification);
		} catch (error) {
			const delayMs = retryDelayMs(job.attempts);
			const failure = await repository.fail(job, workerId, error, delayMs);
			await updateNotification(job, {
				message: failure.permanent
					? String(error?.message ?? error)
					: `The job will retry automatically. ${String(error?.message ?? error)}`,
				metadata: {
					attempts: failure.attempts,
					jobId: job.id,
					status: failure.permanent ? 'failed' : 'retrying',
				},
				reopen: true,
				severity: failure.permanent ? 'error' : 'warning',
				title: failure.permanent ? 'Background job failed' : 'Background job retrying',
			});
			console.error('Background job processing failed', {
				attempts: failure.attempts,
				error: error.message,
				jobId: job.id,
				type: job.type,
			});
		}

		return true;
	}

	async function run() {
		while (running) {
			try {
				const processed = await processNext();
				if (!processed && running) {
					await delay(pollIntervalMs, undefined, {
						signal: abortController.signal,
					});
				}
			} catch (error) {
				if (error.name !== 'AbortError') {
					console.error('Background job worker failed', {
						error: error.message,
					});
				}
				if (running) {
					await delay(pollIntervalMs, undefined, {
						signal: abortController.signal,
					}).catch(() => {});
				}
			}
		}
	}

	function start() {
		if (running) return;
		running = true;
		abortController = new AbortController();
		loopPromise = run();
	}

	async function stop() {
		if (!running) return;
		running = false;
		abortController.abort();
		await loopPromise;
	}

	return {
		processNext,
		start,
		stop,
	};
}

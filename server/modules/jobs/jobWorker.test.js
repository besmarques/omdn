import { describe, expect, it, vi } from 'vitest';
import createJobWorker from './jobWorker.js';

describe('background job worker', () => {
	it('checkpoints resumable jobs and updates their notification', async () => {
		const job = {
			attempts: 0,
			id: 12,
			maxAttempts: 5,
			notificationId: 8,
			payload: {},
			progressCurrent: 0,
			progressTotal: 10,
			state: {},
			type: 'example',
		};
		const repository = {
			checkpoint: vi.fn(),
			claimNext: vi.fn().mockResolvedValue(job),
		};
		const notifications = { update: vi.fn() };
		const registry = {
			get: () => ({
				process: vi.fn().mockResolvedValue({
					done: false,
					notification: { message: '5 of 10', title: 'Working' },
					progressCurrent: 5,
					progressTotal: 10,
					state: { cursor: 5 },
				}),
			}),
		};

		const worker = createJobWorker({ notifications, registry, repository, workerId: 'worker-1' });
		await expect(worker.processNext()).resolves.toBe(true);
		expect(repository.checkpoint).toHaveBeenCalledWith(
			job,
			'worker-1',
			expect.objectContaining({ progressCurrent: 5, state: { cursor: 5 } }),
		);
		expect(notifications.update).toHaveBeenCalledWith(8, expect.objectContaining({ title: 'Working' }));
	});

	it('marks a completed job and reuses the same notification', async () => {
		const job = {
			attempts: 0,
			id: 13,
			maxAttempts: 5,
			notificationId: 9,
			payload: {},
			progressCurrent: 5,
			progressTotal: 10,
			state: {},
			type: 'example',
		};
		const repository = {
			claimNext: vi.fn().mockResolvedValue(job),
			complete: vi.fn(),
		};
		const notifications = { update: vi.fn() };
		const result = {
			done: true,
			notification: { reopen: true, severity: 'success', title: 'Done' },
			progressCurrent: 10,
			progressTotal: 10,
			state: { cursor: 10 },
			status: 'completed',
		};
		const registry = { get: () => ({ process: vi.fn().mockResolvedValue(result) }) };

		const worker = createJobWorker({ notifications, registry, repository, workerId: 'worker-1' });
		await worker.processNext();
		expect(repository.complete).toHaveBeenCalledWith(job, 'worker-1', result);
		expect(notifications.update).toHaveBeenCalledWith(9, expect.objectContaining({ reopen: true, title: 'Done' }));
	});
});

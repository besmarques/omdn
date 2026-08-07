import { describe, expect, it, vi } from 'vitest';
import createNotificationService from './notificationService.js';

describe('notification service', () => {
	it('supports public notifications without a user', async () => {
		const repository = { create: vi.fn(async (value) => ({ id: 1, ...value })) };
		const notification = await createNotificationService(repository).create({
			audience: 'public',
			message: 'Maintenance tonight',
			title: 'Maintenance',
		});
		expect(notification).toMatchObject({ audience: 'public', id: 1 });
	});

	it('requires a target for user notifications', async () => {
		const service = createNotificationService({ create: vi.fn() });
		await expect(service.create({ audience: 'user', message: 'Done', title: 'Job' })).rejects.toThrow('require a user');
	});

	it('can reopen an updated notification', async () => {
		const repository = {
			resetState: vi.fn(),
			update: vi.fn().mockResolvedValue(1),
		};
		const service = createNotificationService(repository);
		await service.update(7, { reopen: true, severity: 'success', title: 'Complete' });
		expect(repository.update).toHaveBeenCalledWith(7, { severity: 'success', title: 'Complete' });
		expect(repository.resetState).toHaveBeenCalledWith(7);
	});
});

import { z } from 'zod';

const stateSchema = z
	.object({
		dismissed: z.boolean().optional(),
		read: z.boolean().optional(),
	})
	.strict()
	.refine((value) => value.dismissed === true || value.read === true, {
		message: 'Choose a notification state change',
	});

function parseId(value) {
	const id = Number(value);
	return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export default function createNotificationController(service) {
	return {
		async list(req, res, next) {
			try {
				const userId = Number(req.session?.userId) || null;
				return res.json({
					status: true,
					data: {
						authenticated: Boolean(userId),
						items: await service.list(userId),
					},
				});
			} catch (error) {
				return next(error);
			}
		},

		async mark(req, res, next) {
			const userId = Number(req.session?.userId) || null;
			if (!userId) return res.status(401).json({ status: false, message: 'Authentication required' });
			const notificationId = parseId(req.params.id);
			if (!notificationId) return res.status(400).json({ status: false, message: 'Invalid notification id' });
			const input = stateSchema.safeParse(req.body);
			if (!input.success) return res.status(400).json({ status: false, message: 'Invalid notification state' });

			try {
				const updated = await service.mark(notificationId, userId, input.data);
				if (!updated) return res.status(404).json({ status: false, message: 'Notification not found' });
				return res.json({ status: true, message: 'Notification updated' });
			} catch (error) {
				return next(error);
			}
		},

		async markAllRead(req, res, next) {
			const userId = Number(req.session?.userId) || null;
			if (!userId) return res.status(401).json({ status: false, message: 'Authentication required' });
			try {
				await service.markAllRead(userId);
				return res.json({ status: true, message: 'Notifications marked as read' });
			} catch (error) {
				return next(error);
			}
		},
	};
}

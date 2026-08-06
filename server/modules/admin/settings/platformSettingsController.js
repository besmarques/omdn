import { z } from 'zod';

const platformSettingsSchema = z
	.object({
		backofficeLocale: z.enum(['en', 'pt']),
	})
	.strict();

export default function createPlatformSettingsController(
	repository,
) {
	return Object.freeze({
		async get(req, res, next) {
			try {
				return res.json({
					status: true,
					data: await repository.getSettings(),
				});
			} catch (error) {
				return next(error);
			}
		},

		async update(req, res, next) {
			const input = platformSettingsSchema.safeParse(
				req.body,
			);

			if (!input.success) {
				return res.status(400).json({
					status: false,
					message: 'Invalid platform settings',
					errors:
						input.error.flatten().fieldErrors,
				});
			}

			try {
				const settings =
					await repository.updateSettings(
						input.data,
						req.auth.user.id,
					);

				return res.json({
					status: true,
					data: settings,
				});
			} catch (error) {
				return next(error);
			}
		},
	});
}

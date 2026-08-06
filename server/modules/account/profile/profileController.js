import { z } from 'zod';

const profileSchema = z
	.object({
		backofficeLocale: z.enum(['en', 'pt']),
		displayName: z.string().trim().min(1).max(100),
	})
	.strict();

export default function createProfileController(repository) {
	return async function updateProfile(req, res, next) {
		const validation = profileSchema.safeParse(req.body);

		if (!validation.success) {
			return res.status(400).json({
				status: false,
				message: 'Invalid profile data',
				errors:
					validation.error.flatten().fieldErrors,
			});
		}

		try {
			const record = await repository.updateProfile(
				req.auth.user.id,
				validation.data,
			);

			if (!record) {
				return res.status(404).json({
					status: false,
					message: 'Account not found',
				});
			}

			const {
				backoffice_locale: backofficeLocale,
				...user
			} = record;

			return res.json({
				status: true,
				message: 'Profile updated',
				data: {
					backofficeLocale,
					permissions: req.auth.permissions,
					roles: req.auth.roles,
					user,
				},
			});
		} catch (error) {
			return next(error);
		}
	};
}

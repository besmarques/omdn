export default function createContentLanguageController(service) {
	async function get(_req, res, next) {
		try {
			const languages = await service.list();
			const defaultLanguage = languages.find((language) => language.default);
			return res.json({
				status: true,
				data: {
					defaultLocale: defaultLanguage?.locale ?? null,
					languages,
				},
			});
		} catch (error) {
			return next(error);
		}
	}

	async function update(req, res, next) {
		try {
			const languages = await service.update(req.body, req.auth.user.id);
			const defaultLanguage = languages.find((language) => language.default);
			return res.json({
				status: true,
				data: {
					defaultLocale: defaultLanguage?.locale ?? null,
					languages,
				},
			});
		} catch (error) {
			if (error instanceof TypeError || error instanceof RangeError) {
				return res.status(400).json({ status: false, message: error.message });
			}
			return next(error);
		}
	}

	return { get, update };
}
